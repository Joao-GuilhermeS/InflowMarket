-- Venda e itens passam por uma única fronteira de escrita.
create schema if not exists inflow_private;
revoke all on schema inflow_private from public, anon;

create table inflow_private.venda_tentativa (
  tenant_id uuid not null references public.tenant(id),
  chave uuid not null,
  usuario_id uuid not null references public.usuario(id),
  dados jsonb not null,
  venda_id uuid not null references public.venda(id),
  primary key (tenant_id, chave)
);
revoke all on inflow_private.venda_tentativa from public, anon, authenticated;
alter table public.tenant add column politica_estoque text not null default 'PERMITIR'
  check (politica_estoque in ('PERMITIR','BLOQUEAR'));

-- As funções legadas continuam disponíveis ao proprietário da operação.
revoke all on function public.obter_proximo_numero_venda(uuid) from public, anon, authenticated;
revoke all on function public.obter_proximo_numero_romaneio(uuid) from public, anon, authenticated;
revoke all on function public.finalizar_venda(uuid) from public, anon, authenticated;
alter function public.finalizar_venda(uuid) set search_path = '';
alter function public.obter_proximo_numero_venda(uuid) set search_path = '';
alter function public.obter_proximo_numero_romaneio(uuid) set search_path = '';
alter function public.finalizar_entrada_mercadoria(uuid) set search_path = '';
revoke insert, update, delete on public.venda from authenticated, anon;
revoke insert, update, delete on public.item_venda from authenticated, anon;
revoke insert, update, delete on public.romaneio from authenticated, anon;

create function public.registrar_venda(
  p_tenant_id uuid, p_cliente_id uuid, p_vendedor_id uuid,
  p_tipo text, p_forma text, p_prazo integer, p_itens jsonb, p_chave uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_usuario public.usuario%rowtype;
  v_tentativa inflow_private.venda_tentativa%rowtype;
  v_dados jsonb;
  v_item jsonb;
  v_produto uuid;
  v_qtd numeric;
  v_preco numeric;
  v_venda uuid;
  v_politica text;
  v_estoque numeric;
begin
  select * into v_usuario from public.usuario
    where auth_user_id = auth.uid() and ativo and excluido_em is null;
  if v_usuario.id is null or not public.tem_acesso_tenant(p_tenant_id) then
    raise exception 'Sessão inválida ou sem acesso à loja.';
  end if;
  select politica_estoque into v_politica from public.tenant where id=p_tenant_id and ativo for share;
  if not found then raise exception 'Loja indisponível.'; end if;
  if p_chave is null then raise exception 'Identificador da tentativa obrigatório.'; end if;
  v_dados := jsonb_build_object('cliente',p_cliente_id,'vendedor',p_vendedor_id,
    'tipo',p_tipo,'forma',p_forma,'prazo',p_prazo,'itens',p_itens);
  -- Uma mesma tentativa concorrente aguarda a primeira transação.
  perform pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':' || p_chave::text, 0));
  select * into v_tentativa from inflow_private.venda_tentativa
    where tenant_id=p_tenant_id and chave=p_chave;
  if found then
    if v_tentativa.usuario_id <> v_usuario.id or v_tentativa.dados <> v_dados then
      raise exception 'Tentativa já registrada com outros dados.';
    end if;
    return v_tentativa.venda_id;
  end if;
  if v_usuario.perfil='VENDEDOR' and p_vendedor_id is distinct from v_usuario.id then
    raise exception 'O vendedor deve ser o usuário autenticado.';
  end if;
  if not exists(select 1 from public.usuario where id=p_vendedor_id and tenant_id=p_tenant_id and ativo and excluido_em is null) then
    raise exception 'Vendedor inválido para esta loja.';
  end if;
  perform id from public.cliente where id=p_cliente_id and tenant_id=p_tenant_id and ativo for update;
  if not found then raise exception 'Cliente inválido para esta loja.'; end if;
  if p_tipo is null or p_tipo not in ('AVISTA','PRAZO') or
     (p_tipo='AVISTA' and (p_forma is null or p_forma not in ('DINHEIRO','CARTAO','PIX') or p_prazo is not null)) or
     (p_tipo='PRAZO' and (p_forma is not null or p_prazo is null or p_prazo < 0)) then
    raise exception 'Condições de venda inválidas.';
  end if;
  if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) not between 1 and 500 then
    raise exception 'Informe de 1 a 500 itens.';
  end if;
  if exists(select 1 from jsonb_array_elements(p_itens) x group by x->>'produto_id' having count(*)>1) then
    raise exception 'Produto repetido na venda.';
  end if;
  -- Ordem estável de bloqueio evita inversão entre vendas simultâneas.
  for v_item in select x from jsonb_array_elements(p_itens) x order by x->>'produto_id' loop
    v_produto := (v_item->>'produto_id')::uuid;
    v_qtd := (v_item->>'quantidade')::numeric;
    v_preco := (v_item->>'preco')::numeric;
    if v_qtd is null or v_qtd::text in ('NaN','Infinity','-Infinity') or v_qtd<=0 or v_qtd<>round(v_qtd,3)
       or v_preco is null or v_preco::text in ('NaN','Infinity','-Infinity') or v_preco<=0 or v_preco<>round(v_preco,2) then
      raise exception 'Quantidade ou preço inválido.';
    end if;
    select quantidade_estoque into v_estoque from public.produto
      where id=v_produto and tenant_id=p_tenant_id and ativo for update;
    if not found then raise exception 'Produto inválido para esta loja.'; end if;
    if v_politica='BLOQUEAR' and v_qtd>v_estoque then
      raise exception 'Estoque insuficiente para o produto %.', v_produto;
    end if;
  end loop;
  insert into public.venda(tenant_id,cliente_id,vendedor_id,numero,tipo_venda,forma_pagamento,prazo_dias)
    values(p_tenant_id,p_cliente_id,p_vendedor_id,1,p_tipo::public.tipo_venda,p_forma::public.forma_pagamento,p_prazo)
    returning id into v_venda;
  insert into public.item_venda(venda_id,produto_id,quantidade,preco_unitario,valor_total)
    select v_venda,(x->>'produto_id')::uuid,(x->>'quantidade')::numeric,(x->>'preco')::numeric,
      round((x->>'quantidade')::numeric*(x->>'preco')::numeric,2)
    from jsonb_array_elements(p_itens) x;
  perform public.finalizar_venda(v_venda);
  insert into inflow_private.venda_tentativa(tenant_id,chave,usuario_id,dados,venda_id)
    values(p_tenant_id,p_chave,v_usuario.id,v_dados,v_venda);
  insert into public.historico(tenant_id,usuario_id,entidade,entidade_id,tipo_operacao,descricao)
    values(p_tenant_id,v_usuario.id,'venda',v_venda,'FINALIZACAO','Venda finalizada');
  return v_venda;
end $$;
revoke all on function public.registrar_venda(uuid,uuid,uuid,text,text,integer,jsonb,uuid) from public, anon;
grant execute on function public.registrar_venda(uuid,uuid,uuid,text,text,integer,jsonb,uuid) to authenticated;

-- A baixa já valida perfil e loja. Executa com o proprietário para que a API
-- não precise conceder UPDATE direto sobre vendas consolidadas.
alter function public.registrar_pagamento_financeiro(uuid,uuid,numeric,text,timestamptz,text,uuid,jsonb)
  security definer;
alter function public.registrar_pagamento_financeiro(uuid,uuid,numeric,text,timestamptz,text,uuid,jsonb)
  set search_path = '';
revoke all on function public.registrar_pagamento_financeiro(uuid,uuid,numeric,text,timestamptz,text,uuid,jsonb) from public, anon;
grant execute on function public.registrar_pagamento_financeiro(uuid,uuid,numeric,text,timestamptz,text,uuid,jsonb) to authenticated;

-- Cancelamento conservador de vendas a prazo sem recebimento ou entrega.
create function public.cancelar_venda(p_venda_id uuid, p_motivo text)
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
     exists(select 1 from public.devolucao where venda_id=v_venda.id and status='REGISTRADA') or
     exists(select 1 from public.romaneio_evento where venda_id=v_venda.id and tipo in ('SAIDA','ENTREGA','DEVOLUCAO')) then
    raise exception 'Cancelamento disponível apenas para venda a prazo sem pagamento, saída ou devolução.';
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
revoke all on function public.cancelar_venda(uuid,text) from public, anon;
grant execute on function public.cancelar_venda(uuid,text) to authenticated;

create function public.configurar_politica_estoque(p_tenant_id uuid, p_politica text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_ator uuid;
  v_anterior text;
begin
  select id into v_ator from public.usuario where auth_user_id=auth.uid() and ativo
    and excluido_em is null and perfil in ('GERENTE','DESENVOLVEDOR');
  if v_ator is null or not public.tem_acesso_tenant(p_tenant_id) then
    raise exception 'Sem permissão para configurar o estoque.';
  end if;
  if p_politica is null or p_politica not in ('PERMITIR','BLOQUEAR') then
    raise exception 'Política de estoque inválida.';
  end if;
  select politica_estoque into v_anterior from public.tenant where id=p_tenant_id for update;
  if not found then raise exception 'Loja não encontrada.'; end if;
  if v_anterior=p_politica then return; end if;
  update public.tenant set politica_estoque=p_politica where id=p_tenant_id;
  insert into public.historico(tenant_id,usuario_id,entidade,entidade_id,tipo_operacao,descricao,valor_anterior,valor_novo)
    values(p_tenant_id,v_ator,'tenant',p_tenant_id,'POLITICA_ESTOQUE','Alteração da política de estoque',
      jsonb_build_object('politica',v_anterior),jsonb_build_object('politica',p_politica));
end $$;
revoke all on function public.configurar_politica_estoque(uuid,text) from public,anon;
grant execute on function public.configurar_politica_estoque(uuid,text) to authenticated;

-- A alteração direta da loja não pode contornar a auditoria da política.
revoke update on public.tenant from authenticated, anon;
grant update (nome,documento,telefone,email,endereco,logo,ativo) on public.tenant to authenticated;

-- Saldos e trilhas financeiras são escritos pelas operações do servidor.
revoke insert, update, delete on public.pagamento, public.pagamento_aplicacao,
  public.conta_cliente, public.historico, public.movimentacao_estoque,
  public.devolucao, public.item_devolucao from authenticated, anon;
-- O cadastro de produto não pode alterar diretamente o saldo físico.
revoke insert, update on public.produto from authenticated, anon;
grant insert (tenant_id,nome,descricao,unidade,ativo) on public.produto to authenticated;
grant update (nome,descricao,unidade,ativo) on public.produto to authenticated;

-- Entradas ainda usam rascunhos na interface. Apenas rascunhos podem ser
-- inseridos ou excluídos, e seus itens não podem mudar após a finalização.
revoke update on public.entrada_mercadoria from authenticated, anon;
revoke update, delete on public.item_entrada from authenticated, anon;
create policy entrada_inserir_aberta on public.entrada_mercadoria as restrictive
  for insert to authenticated with check (status='ABERTA');
create policy entrada_excluir_aberta on public.entrada_mercadoria as restrictive
  for delete to authenticated using (status='ABERTA');
create policy item_entrada_inserir_aberta on public.item_entrada as restrictive
  for insert to authenticated with check (exists (
    select 1 from public.entrada_mercadoria e where e.id=entrada_id and e.status='ABERTA'
  ));
