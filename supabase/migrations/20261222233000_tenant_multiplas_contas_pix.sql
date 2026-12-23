create table public.tenant_pix_conta (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete cascade,
  nome varchar(80) not null check (length(trim(nome)) between 1 and 80),
  pix_key varchar(77) not null check (pix_key ~ '^[!-~]{1,77}$'),
  pix_receiver_name varchar(25) not null check (length(trim(pix_receiver_name)) between 1 and 25),
  pix_city varchar(15) not null check (length(trim(pix_city)) between 1 and 15),
  ativo boolean not null default true,
  criada_em timestamptz not null default now(),
  unique (tenant_id, id)
);

create unique index tenant_pix_conta_chave_unica
  on public.tenant_pix_conta (tenant_id, lower(trim(pix_key)));
create index tenant_pix_conta_ativa_idx
  on public.tenant_pix_conta (tenant_id, criada_em)
  where ativo;

alter table public.tenant_pix_conta enable row level security;
create policy tenant_pix_conta_select on public.tenant_pix_conta
  for select to authenticated
  using (public.tem_acesso_tenant(tenant_id));
create policy tenant_pix_conta_insert on public.tenant_pix_conta
  for insert to authenticated
  with check (
    public.tem_acesso_tenant(tenant_id)
    and public.is_gerente_ou_desenvolvedor()
  );
create policy tenant_pix_conta_update on public.tenant_pix_conta
  for update to authenticated
  using (
    public.tem_acesso_tenant(tenant_id)
    and public.is_gerente_ou_desenvolvedor()
  )
  with check (
    public.tem_acesso_tenant(tenant_id)
    and public.is_gerente_ou_desenvolvedor()
  );
revoke all on public.tenant_pix_conta from public, anon, authenticated;
grant select, insert, update on public.tenant_pix_conta to authenticated;

insert into public.tenant_pix_conta (tenant_id, nome, pix_key, pix_receiver_name, pix_city)
select id, 'Conta Pix principal', pix_key, pix_receiver_name, pix_city
from public.tenant
where nullif(trim(pix_key), '') is not null
  and pix_key ~ '^[!-~]{1,77}$'
  and nullif(trim(pix_receiver_name), '') is not null
  and length(trim(pix_receiver_name)) <= 25
  and nullif(trim(pix_city), '') is not null
  and length(trim(pix_city)) <= 15
on conflict do nothing;

alter table public.venda
  add column pix_conta_id uuid,
  add column pix_destino text,
  add column pix_recebedor varchar(25),
  add column pix_cidade varchar(15),
  add constraint venda_pix_conta_tenant_fk
    foreign key (tenant_id, pix_conta_id)
    references public.tenant_pix_conta (tenant_id, id)
    on delete restrict,
  add constraint venda_pix_dados_check check (
    (pix_conta_id is null and pix_destino is null and pix_recebedor is null and pix_cidade is null)
    or
    (pix_conta_id is not null and pix_destino is not null and pix_recebedor is not null and pix_cidade is not null)
  );

drop function public.registrar_venda_offline(uuid,uuid,uuid,text,text,integer,jsonb,uuid,uuid,timestamptz,uuid);
drop function public.registrar_venda(uuid,uuid,uuid,text,text,integer,jsonb,uuid);

create function public.registrar_venda(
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
    if v_politica='BLOQUEAR' and v_qtd>v_estoque then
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
revoke all on function public.registrar_venda(uuid,uuid,uuid,text,text,integer,jsonb,uuid,uuid)
  from public, anon;
grant execute on function public.registrar_venda(uuid,uuid,uuid,text,text,integer,jsonb,uuid,uuid)
  to authenticated;

create function public.registrar_venda_offline(
  p_tenant_id uuid, p_cliente_id uuid, p_vendedor_id uuid,
  p_tipo text, p_forma text, p_prazo integer, p_itens jsonb, p_chave uuid,
  p_terminal_id uuid, p_ocorrida_em timestamptz, p_operador_id uuid,
  p_pix_conta_id uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_venda uuid;
  v_usuario uuid;
  v_origem inflow_private.venda_origem%rowtype;
begin
  if p_chave is null or p_terminal_id is null or p_ocorrida_em is null or
     not pg_catalog.isfinite(p_ocorrida_em) or p_ocorrida_em > now() + interval '10 minutes' or
     p_ocorrida_em < timestamptz '2000-01-01 00:00:00+00' then
    raise exception 'Origem da venda inválida. Verifique o relógio do terminal.';
  end if;
  select id into v_usuario from public.usuario
    where auth_user_id = auth.uid() and ativo and excluido_em is null;
  if v_usuario is null or v_usuario is distinct from p_operador_id or not public.tem_acesso_tenant(p_tenant_id) then
    raise exception 'Sessão inválida ou sem acesso à loja.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_tenant_id::text || ':' || p_chave::text, 0)
  );
  select * into v_origem from inflow_private.venda_origem
    where tenant_id = p_tenant_id and chave = p_chave;
  if found then
    if v_origem.usuario_id <> v_usuario or v_origem.terminal_id <> p_terminal_id or
       v_origem.ocorrida_em <> p_ocorrida_em then
      raise exception 'Origem já registrada com outros dados.';
    end if;
    return public.registrar_venda(p_tenant_id, p_cliente_id, p_vendedor_id,
      p_tipo, p_forma, p_prazo, p_itens, p_chave, p_pix_conta_id);
  end if;
  if exists(select 1 from inflow_private.venda_tentativa
    where tenant_id = p_tenant_id and chave = p_chave) then
    raise exception 'Chave já utilizada por outra origem.';
  end if;
  if p_ocorrida_em < now() - interval '30 days' then
    raise exception 'Venda com mais de 30 dias exige conciliação manual.';
  end if;
  v_venda := public.registrar_venda(p_tenant_id, p_cliente_id, p_vendedor_id,
    p_tipo, p_forma, p_prazo, p_itens, p_chave, p_pix_conta_id);
  update public.venda set data_venda = p_ocorrida_em,
    data_vencimento = case when p_tipo = 'PRAZO'
      then (p_ocorrida_em at time zone 'America/Sao_Paulo')::date + p_prazo else null end
    where id = v_venda;
  insert into inflow_private.venda_origem(tenant_id, chave, venda_id, usuario_id, terminal_id, ocorrida_em)
    values(p_tenant_id, p_chave, v_venda, v_usuario, p_terminal_id, p_ocorrida_em);
  insert into public.historico(tenant_id, usuario_id, entidade, entidade_id, tipo_operacao, descricao)
    values(p_tenant_id, v_usuario, 'venda', v_venda, 'FINALIZACAO',
      'Origem local registrada. Terminal ' || p_terminal_id::text || ', chave ' || p_chave::text);
  return v_venda;
end $$;
revoke all on function public.registrar_venda_offline(uuid,uuid,uuid,text,text,integer,jsonb,uuid,uuid,timestamptz,uuid,uuid)
  from public, anon;
grant execute on function public.registrar_venda_offline(uuid,uuid,uuid,text,text,integer,jsonb,uuid,uuid,timestamptz,uuid,uuid)
  to authenticated;

create or replace function public.registrar_pagamento_pix_destino()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_conta public.tenant_pix_conta%rowtype;
begin
  -- A versão anterior gravava esta observação com codificação incorreta.
  if new.observacao like 'Pagamento referente % venda %' then
    new.observacao := replace(new.observacao, U&'\00C3\00A0', U&'\00E0');
  end if;
  if new.forma_pagamento::text = 'PIX' and new.pix_destino is null then
    select v.pix_destino into new.pix_destino
    from public.venda v
    where v.tenant_id = new.tenant_id
      and v.cliente_id = new.cliente_id
      and v.forma_pagamento::text = 'PIX'
      and v.status::text = 'PAGA'
      and new.observacao = 'Pagamento referente à venda ' || v.numero::text
    limit 1;
    if new.pix_destino is null then
      select * into v_conta
      from public.tenant_pix_conta c
      where c.tenant_id = new.tenant_id and c.ativo
      order by c.criada_em, c.id
      limit 1;
      if (select count(*) from public.tenant_pix_conta c
          where c.tenant_id = new.tenant_id and c.ativo) = 1 then
        new.pix_destino := v_conta.pix_key;
      else
        select t.pix_key into new.pix_destino
        from public.tenant t where t.id = new.tenant_id;
      end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.registrar_pagamento_pix_destino() from public, anon, authenticated;
