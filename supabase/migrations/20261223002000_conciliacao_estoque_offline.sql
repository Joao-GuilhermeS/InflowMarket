-- Autorização individual para venda offline já entregue. O registro e a venda
-- são gravados na mesma transação. A política geral de estoque permanece ativa.
create table inflow_private.venda_conciliacao_estoque (
  tenant_id uuid not null references public.tenant(id),
  chave uuid not null,
  usuario_id uuid not null references public.usuario(id),
  terminal_id uuid not null,
  ocorrida_em timestamptz not null,
  motivo text not null check (length(trim(motivo)) between 10 and 1000),
  dados jsonb not null,
  autorizada_em timestamptz not null default now(),
  venda_id uuid references public.venda(id),
  primary key (tenant_id, chave)
);
revoke all on inflow_private.venda_conciliacao_estoque from public, anon, authenticated;
alter table inflow_private.venda_conciliacao_estoque enable row level security;

create or replace function public.registrar_venda(
  p_tenant_id uuid, p_cliente_id uuid, p_vendedor_id uuid,
  p_tipo text, p_forma text, p_prazo integer, p_itens jsonb, p_chave uuid,
  p_pix_conta_id uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_usuario public.usuario%rowtype;
  v_tentativa inflow_private.venda_tentativa%rowtype;
  v_pix_conta public.tenant_pix_conta%rowtype;
  v_pix_conta_id uuid;
  v_pix_contas_ativas integer;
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
  if p_pix_conta_id is not null then
    v_dados := v_dados || jsonb_build_object('pix_conta',p_pix_conta_id);
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_tenant_id::text || ':' || p_chave::text, 0)
  );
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
  if p_forma='PIX' then
    v_pix_conta_id := p_pix_conta_id;
    if v_pix_conta_id is null then
      select count(*), (array_agg(id order by criada_em, id))[1]
        into v_pix_contas_ativas, v_pix_conta_id
        from public.tenant_pix_conta
        where tenant_id=p_tenant_id and ativo;
      if v_pix_contas_ativas <> 1 then
        raise exception 'Selecione uma conta Pix ativa para esta venda.';
      end if;
    end if;
    select * into v_pix_conta from public.tenant_pix_conta
      where id=v_pix_conta_id and tenant_id=p_tenant_id and ativo
      for share;
    if not found then raise exception 'Conta Pix inválida ou inativa para esta loja.'; end if;
  elsif p_pix_conta_id is not null then
    raise exception 'Conta Pix só pode ser informada em venda Pix.';
  end if;
  if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) not between 1 and 500 then
    raise exception 'Informe de 1 a 500 itens.';
  end if;
  if exists(select 1 from jsonb_array_elements(p_itens) x group by x->>'produto_id' having count(*)>1) then
    raise exception 'Produto repetido na venda.';
  end if;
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
    if v_politica='BLOQUEAR' and v_qtd>v_estoque and not exists (
      select 1 from inflow_private.venda_conciliacao_estoque c
      where c.tenant_id=p_tenant_id and c.chave=p_chave
        and c.usuario_id=v_usuario.id and c.dados=v_dados and c.venda_id is null
    ) then
      raise exception 'Estoque insuficiente para o produto %.', v_produto;
    end if;
  end loop;
  insert into public.venda(
    tenant_id,cliente_id,vendedor_id,numero,tipo_venda,forma_pagamento,prazo_dias,
    pix_conta_id,pix_destino,pix_recebedor,pix_cidade
  )
    values(
      p_tenant_id,p_cliente_id,p_vendedor_id,1,p_tipo::public.tipo_venda,
      p_forma::public.forma_pagamento,p_prazo,
      v_pix_conta.id,v_pix_conta.pix_key,v_pix_conta.pix_receiver_name,v_pix_conta.pix_city
    )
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

create function public.conciliar_venda_offline(
  p_tenant_id uuid, p_cliente_id uuid, p_vendedor_id uuid,
  p_tipo text, p_forma text, p_prazo integer, p_itens jsonb, p_chave uuid,
  p_terminal_id uuid, p_ocorrida_em timestamptz, p_operador_id uuid,
  p_motivo text, p_entrega_confirmada boolean, p_pix_conta_id uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ator public.usuario%rowtype;
  v_dados jsonb;
  v_venda uuid;
begin
  select * into v_ator from public.usuario
    where auth_user_id=auth.uid() and ativo and excluido_em is null;
  if v_ator.id is null or v_ator.perfil not in ('GERENTE','DESENVOLVEDOR')
     or not public.tem_acesso_tenant(p_tenant_id) or v_ator.id is distinct from p_operador_id then
    raise exception 'Conciliação exige o gerente da sessão original com acesso à loja.';
  end if;
  if p_entrega_confirmada is distinct from true or p_motivo is null
     or length(trim(p_motivo)) not between 10 and 1000 then
    raise exception 'Confirme a entrega e informe um motivo de 10 a 1000 caracteres.';
  end if;
  if p_chave is null then raise exception 'Identificador da tentativa obrigatório.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_tenant_id::text || ':' || p_chave::text, 0)
  );
  -- Se já foi registrada, a rotina original valida chave, origem e dados.
  if exists(select 1 from inflow_private.venda_origem
      where tenant_id=p_tenant_id and chave=p_chave) then
    return public.registrar_venda_offline(p_tenant_id,p_cliente_id,p_vendedor_id,
      p_tipo,p_forma,p_prazo,p_itens,p_chave,p_terminal_id,p_ocorrida_em,p_operador_id,p_pix_conta_id);
  end if;
  v_dados := jsonb_build_object('cliente',p_cliente_id,'vendedor',p_vendedor_id,
    'tipo',p_tipo,'forma',p_forma,'prazo',p_prazo,'itens',p_itens);
  if p_pix_conta_id is not null then
    v_dados := v_dados || jsonb_build_object('pix_conta',p_pix_conta_id);
  end if;
  insert into inflow_private.venda_conciliacao_estoque
    (tenant_id,chave,usuario_id,terminal_id,ocorrida_em,motivo,dados)
    values(p_tenant_id,p_chave,v_ator.id,p_terminal_id,p_ocorrida_em,trim(p_motivo),v_dados);
  v_venda := public.registrar_venda_offline(p_tenant_id,p_cliente_id,p_vendedor_id,
    p_tipo,p_forma,p_prazo,p_itens,p_chave,p_terminal_id,p_ocorrida_em,p_operador_id,p_pix_conta_id);
  update inflow_private.venda_conciliacao_estoque set venda_id=v_venda
    where tenant_id=p_tenant_id and chave=p_chave;
  insert into public.historico(tenant_id,usuario_id,entidade,entidade_id,tipo_operacao,descricao)
    values(p_tenant_id,v_ator.id,'venda',v_venda,'FINALIZACAO',
      'Conciliação de estoque de venda offline. Chave ' || p_chave::text || '. Motivo: ' || trim(p_motivo));
  return v_venda;
end $$;
revoke all on function public.conciliar_venda_offline(uuid,uuid,uuid,text,text,integer,jsonb,uuid,uuid,timestamptz,uuid,text,boolean,uuid)
  from public, anon;
grant execute on function public.conciliar_venda_offline(uuid,uuid,uuid,text,text,integer,jsonb,uuid,uuid,timestamptz,uuid,text,boolean,uuid)
  to authenticated;
