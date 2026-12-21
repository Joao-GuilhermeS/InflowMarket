-- Retira o acompanhamento de entregas. Mantem registros antigos para auditoria.
alter table public.devolucao add column chave_registro uuid unique;
alter table public.devolucao add column dados_registro jsonb;
drop function public.registrar_romaneio_evento(uuid,text,timestamptz,jsonb,uuid);
drop function inflow_private.registrar_romaneio_evento(uuid,text,timestamptz,jsonb,uuid);
revoke all on public.romaneio_evento from authenticated,anon;
alter table public.romaneio_evento set schema inflow_private;
create function inflow_private.registrar_devolucao_venda(
  p_venda_id uuid, p_data timestamptz, p_detalhes jsonb, p_chave uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_usuario public.usuario%rowtype;
  v_venda public.venda%rowtype;
  v_anterior public.devolucao%rowtype;
  v_item public.item_venda%rowtype;
  v_produto public.produto%rowtype;
  v_linha record;
  v_devolucao uuid;
  v_item_devolucao uuid;
  v_qtd numeric;
  v_acumulado numeric;
  v_total numeric(15,2) := 0;
  v_credito numeric(15,2);
  v_estorno numeric(15,2);
begin
  select * into v_usuario from public.usuario where auth_user_id = auth.uid() and ativo and excluido_em is null;
  if auth.uid() is null or v_usuario.id is null then raise exception 'Sessão inválida ou usuário inativo.'; end if;
  if v_usuario.perfil not in ('GERENTE','DESENVOLVEDOR') then raise exception 'Apenas gerentes podem registrar devolucoes.'; end if;
  if p_chave is null then raise exception 'Identificador de tentativa obrigatório.'; end if;
  perform c.id from public.cliente c join public.venda v on v.cliente_id=c.id where v.id=p_venda_id for update of c;
  select * into v_venda from public.venda where id=p_venda_id for update;
  if v_venda.id is null or not public.tem_acesso_tenant(v_venda.tenant_id) then raise exception 'Venda não encontrada ou sem acesso a esta loja.'; end if;
  if v_venda.status = 'CANCELADA' then raise exception 'Não é possível movimentar uma venda cancelada.'; end if;
  perform id from public.romaneio where venda_id=p_venda_id for update;
  if not found then raise exception 'Romaneio não encontrado.'; end if;
  select * into v_anterior from public.devolucao where chave_registro=p_chave;
  if found then
    if v_anterior.venda_id is distinct from p_venda_id or v_anterior.data is distinct from p_data or v_anterior.dados_registro is distinct from p_detalhes then
      raise exception 'Tentativa ja registrada com outros dados.';
    end if;
    return v_anterior.id;
  end if;
  if p_data is null or not isfinite(p_data) or p_data > now()+interval '1 minute' or p_data < v_venda.data_venda then raise exception 'Data inválida, futura ou anterior à venda.'; end if;
  if p_detalhes is null or jsonb_typeof(p_detalhes) <> 'object' or octet_length(p_detalhes::text)>100000 then raise exception 'Dados invalidos.'; end if;
  if length(coalesce(p_detalhes->>'observacao','')) > 2000 then raise exception 'Motivo muito longo.'; end if;
  if true then
    if jsonb_typeof(p_detalhes->'itens') is distinct from 'array' or jsonb_array_length(p_detalhes->'itens')=0 then raise exception 'Informe pelo menos um item.'; end if;
    if exists(select 1 from jsonb_array_elements(p_detalhes->'itens') x group by x->>'item_id' having count(*)>1) then raise exception 'Item repetido na mesma operação.'; end if;
    for v_linha in select x->>'item_id' as item_id, x->>'quantidade' as quantidade from jsonb_array_elements(p_detalhes->'itens') x loop
      select * into v_item from public.item_venda where id=v_linha.item_id::uuid and venda_id=p_venda_id;
      if v_item.id is null then raise exception 'Item não pertence à venda.'; end if;
      v_qtd := v_linha.quantidade::numeric;
      if v_qtd is null or v_qtd::text in ('NaN','Infinity','-Infinity') or v_qtd<=0 or v_qtd<>round(v_qtd,3) then raise exception 'Quantidade inválida. Utilize até três casas decimais.'; end if;
      select coalesce(sum(i.quantidade),0) into v_acumulado from public.item_devolucao i join public.devolucao d on d.id=i.devolucao_id where i.item_venda_id=v_item.id and d.status='REGISTRADA';
      if v_qtd+v_acumulado>v_item.quantidade then raise exception 'Quantidade excede o saldo disponível do item.'; end if;
      v_total := v_total+round(v_qtd*v_item.preco_unitario,2);
    end loop;
  end if;
  if true then
    v_credito := least(v_total,v_venda.saldo);
    v_estorno := v_total-v_credito;
    if trim(coalesce(p_detalhes->>'observacao',''))='' then raise exception 'Informe o motivo da devolução.'; end if;
    if v_estorno>0 and coalesce((p_detalhes->>'estorno_confirmado')::boolean,false)=false then raise exception 'Confirme o estorno externo dos valores já recebidos.'; end if;
    insert into public.devolucao(tenant_id,venda_id,usuario_id,valor_total,motivo,estorno_externo,data,valor_abatido,valor_estornado)
      values(v_venda.tenant_id,p_venda_id,v_usuario.id,v_total,p_detalhes->>'observacao',v_estorno>0,p_data,v_credito,v_estorno) returning id into v_devolucao;
    for v_linha in select i.id,x->>'quantidade' as quantidade from jsonb_array_elements(p_detalhes->'itens') x join public.item_venda i on i.id=(x->>'item_id')::uuid order by i.produto_id,i.id loop
      select * into v_item from public.item_venda where id=v_linha.id;
      select * into v_produto from public.produto where id=v_item.produto_id and tenant_id=v_venda.tenant_id for update;
      if v_produto.id is null then raise exception 'Produto inválido para esta loja.'; end if;
      v_qtd := v_linha.quantidade::numeric;
      insert into public.item_devolucao(devolucao_id,item_venda_id,produto_id,quantidade,valor_unitario,valor_total)
        values(v_devolucao,v_item.id,v_item.produto_id,v_qtd,v_item.preco_unitario,round(v_qtd*v_item.preco_unitario,2)) returning id into v_item_devolucao;
      update public.produto set quantidade_estoque=quantidade_estoque+v_qtd where id=v_produto.id;
      insert into public.movimentacao_estoque(tenant_id,produto_id,usuario_id,item_devolucao_id,tipo,quantidade,saldo_anterior,saldo_posterior,data)
        values(v_venda.tenant_id,v_produto.id,v_usuario.id,v_item_devolucao,'DEVOLUCAO',v_qtd,v_produto.quantidade_estoque,v_produto.quantidade_estoque+v_qtd,p_data);
    end loop;
    update public.venda set saldo=saldo-v_credito,status=case when saldo-v_credito=0 then 'PAGA'::public.status_venda when data_vencimento<(now() at time zone 'America/Sao_Paulo')::date then 'VENCIDA'::public.status_venda else 'EM_ABERTO'::public.status_venda end,data_atualizacao=now() where id=p_venda_id;
    update public.conta_cliente set saldo_devedor=(select coalesce(sum(saldo),0) from public.venda where cliente_id=v_venda.cliente_id and status<>'CANCELADA'),data_atualizacao=now() where cliente_id=v_venda.cliente_id;
  end if;
  update public.devolucao set chave_registro=p_chave,dados_registro=p_detalhes where id=v_devolucao;
  insert into public.historico(tenant_id,usuario_id,entidade,entidade_id,tipo_operacao,descricao,valor_novo)
    values(v_venda.tenant_id,v_usuario.id,'devolucao',v_devolucao,'DEVOLUCAO','Devolucao de venda',jsonb_build_object('venda_id',p_venda_id));
  return v_devolucao;
end $$;
revoke all on function inflow_private.registrar_devolucao_venda(uuid,timestamptz,jsonb,uuid) from public,anon;
grant execute on function inflow_private.registrar_devolucao_venda(uuid,timestamptz,jsonb,uuid) to authenticated;
create function public.registrar_devolucao_venda(p_venda_id uuid,p_data timestamptz,p_detalhes jsonb,p_chave uuid)
returns uuid language sql security invoker set search_path='' as $$ select inflow_private.registrar_devolucao_venda(p_venda_id,p_data,p_detalhes,p_chave) $$;
revoke all on function public.registrar_devolucao_venda(uuid,timestamptz,jsonb,uuid) from public,anon;
grant execute on function public.registrar_devolucao_venda(uuid,timestamptz,jsonb,uuid) to authenticated;
create or replace function public.cancelar_venda(p_venda_id uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ator public.usuario%rowtype;
  v_venda public.venda%rowtype;
  v_item public.item_venda%rowtype;
  v_produto public.produto%rowtype;
begin
  select * into v_ator from public.usuario where auth_user_id=auth.uid() and ativo and excluido_em is null;
  if v_ator.id is null or v_ator.perfil not in ('GERENTE','DESENVOLVEDOR') then
    raise exception 'Apenas gerentes e desenvolvedores podem cancelar vendas.';
  end if;
  if p_motivo is null or length(trim(p_motivo)) not between 3 and 2000 then
    raise exception 'Informe um motivo de 3 a 2000 caracteres.';
  end if;
  -- Mesma ordem de bloqueio usada nas baixas e devoluções.
  perform c.id from public.cliente c join public.venda v on v.cliente_id=c.id
    where v.id=p_venda_id and public.tem_acesso_tenant(v.tenant_id) for update of c;
  if not found then raise exception 'Venda não encontrada ou sem acesso.'; end if;
  select * into v_venda from public.venda where id=p_venda_id for update;
  if not public.tem_acesso_tenant(v_venda.tenant_id) then raise exception 'Sem acesso à loja.'; end if;
  if v_venda.status='CANCELADA' then return v_venda.id; end if;
  if not exists(select 1 from public.romaneio where venda_id=v_venda.id) or
     v_venda.tipo_venda<>'PRAZO' or v_venda.valor_pago<>0 or v_venda.saldo<>v_venda.valor_total or
     exists(select 1 from public.pagamento_aplicacao a join public.pagamento p on p.id=a.pagamento_id
       where a.venda_id=v_venda.id and p.status='REGISTRADO') or
     exists(select 1 from public.devolucao where venda_id=v_venda.id and status='REGISTRADA') then
    raise exception 'Cancelamento disponível apenas para venda a prazo sem pagamento ou devolução.';
  end if;
  for v_item in select * from public.item_venda where venda_id=v_venda.id order by produto_id,id loop
    select * into v_produto from public.produto where id=v_item.produto_id and tenant_id=v_venda.tenant_id for update;
    if v_produto.id is null then raise exception 'Produto inválido para esta loja.'; end if;
    update public.produto set quantidade_estoque=quantidade_estoque+v_item.quantidade where id=v_produto.id;
    insert into public.movimentacao_estoque(tenant_id,produto_id,usuario_id,item_venda_id,tipo,quantidade,saldo_anterior,saldo_posterior)
      values(v_venda.tenant_id,v_produto.id,v_ator.id,v_item.id,'CANCELAMENTO',v_item.quantidade,
        v_produto.quantidade_estoque,v_produto.quantidade_estoque+v_item.quantidade);
  end loop;
  update public.venda set status='CANCELADA',saldo=0,data_atualizacao=now() where id=v_venda.id;
  update public.conta_cliente set saldo_devedor=(select coalesce(sum(saldo),0) from public.venda
    where cliente_id=v_venda.cliente_id and tenant_id=v_venda.tenant_id and status<>'CANCELADA'),
    data_atualizacao=now() where cliente_id=v_venda.cliente_id;
  insert into public.historico(tenant_id,usuario_id,entidade,entidade_id,tipo_operacao,descricao,valor_anterior,valor_novo)
    values(v_venda.tenant_id,v_ator.id,'venda',v_venda.id,'CANCELAMENTO',trim(p_motivo),
      jsonb_build_object('status',v_venda.status,'saldo',v_venda.saldo),
      jsonb_build_object('status','CANCELADA','saldo',0));
  return v_venda.id;
end $$;
