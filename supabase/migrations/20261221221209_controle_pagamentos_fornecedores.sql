-- A entrada finalizada é o título. Os pagamentos são lançamentos por entrada.
create table public.pagamento_fornecedor (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete restrict,
  entrada_id uuid not null references public.entrada_mercadoria(id) on delete restrict,
  usuario_id uuid not null references public.usuario(id) on delete restrict,
  chave_registro uuid not null unique,
  data date not null,
  tipo text not null check (tipo in ('DINHEIRO','PIX','FRETE','TRANSFERENCIA','BOLETO','OUTRO')),
  valor numeric(15,2) not null check (valor > 0),
  observacao text check (length(observacao) <= 500),
  criado_em timestamptz not null default now(),
  estornado_em timestamptz,
  estornado_por uuid references public.usuario(id) on delete restrict,
  motivo_estorno text,
  constraint pagamento_fornecedor_estorno_check check (
    (estornado_em is null and estornado_por is null and motivo_estorno is null) or
    (estornado_em is not null and estornado_por is not null and length(trim(motivo_estorno)) between 3 and 500)
  )
);
create index pagamento_fornecedor_entrada_idx on public.pagamento_fornecedor(entrada_id);
create index pagamento_fornecedor_tenant_idx on public.pagamento_fornecedor(tenant_id);
alter table public.pagamento_fornecedor enable row level security;
create policy pagamento_fornecedor_leitura on public.pagamento_fornecedor
  for select to authenticated using (
    public.tem_acesso_tenant(tenant_id) and public.is_gerente_ou_desenvolvedor()
  );
revoke all on public.pagamento_fornecedor from public, anon, authenticated;
grant select on public.pagamento_fornecedor to authenticated;

-- Impede criar títulos diretamente ou apagar uma entrada já contabilizada.
create policy entrada_aberta_insert on public.entrada_mercadoria as restrictive
  for insert to authenticated with check (
    status = 'ABERTA' and usuario_id = (public.get_current_usuario()).id
    and exists (select 1 from public.fornecedor f where f.id = fornecedor_id and f.tenant_id = entrada_mercadoria.tenant_id and f.ativo)
  );
create policy entrada_aberta_delete on public.entrada_mercadoria as restrictive
  for delete to authenticated using (status = 'ABERTA');
create policy item_entrada_aberta_insert on public.item_entrada as restrictive
  for insert to authenticated with check (
    exists (select 1 from public.entrada_mercadoria e join public.produto p on p.id = produto_id
      where e.id = entrada_id and e.status = 'ABERTA' and p.tenant_id = e.tenant_id)
  );
-- Serializa inclusão de itens com a finalização da entrada.
create function public.validar_item_entrada_aberta() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  select e.status::text into v_status from public.entrada_mercadoria e
    where e.id = new.entrada_id for update;
  if v_status is distinct from 'ABERTA' then
    raise exception 'Somente entradas abertas aceitam itens.';
  end if;
  return new;
end $$;
revoke all on function public.validar_item_entrada_aberta() from public, anon, authenticated;
create trigger validar_item_entrada_aberta before insert on public.item_entrada
  for each row execute function public.validar_item_entrada_aberta();

-- security_invoker mantém as políticas das tabelas de origem.
create view public.contas_fornecedores with (security_invoker = true) as
select e.id as entrada_id, e.tenant_id, e.fornecedor_id, f.nome as fornecedor_nome,
  e.data, e.observacao, e.valor_total,
  coalesce(p.total, 0)::numeric(15,2) as valor_pago,
  (e.valor_total - coalesce(p.total, 0))::numeric(15,2) as saldo
from public.entrada_mercadoria e
join public.fornecedor f on f.id = e.fornecedor_id and f.tenant_id = e.tenant_id
left join lateral (
  select sum(p.valor) as total from public.pagamento_fornecedor p
  where p.entrada_id = e.id and p.estornado_em is null
) p on true
where e.status = 'FINALIZADA' and public.is_gerente_ou_desenvolvedor();
revoke all on public.contas_fornecedores from public, anon, authenticated;
grant select on public.contas_fornecedores to authenticated;

-- Paginação e totais no servidor. Os indicadores abrangem o fornecedor
-- selecionado, independentemente da busca e da situação da lista.
create function public.consultar_contas_fornecedores(
  p_fornecedor uuid default null, p_busca text default '', p_situacao text default 'TODOS',
  p_pagina integer default 1, p_tamanho integer default 10
) returns jsonb language sql stable security invoker set search_path = '' as $$
  with base as materialized (
    select * from public.contas_fornecedores
    where p_fornecedor is null or fornecedor_id = p_fornecedor
  ), filtradas as materialized (
    select * from base
    where (coalesce(trim(p_busca), '') = '' or
      strpos(lower(fornecedor_nome || ' ' || coalesce(observacao, '') || ' ' || entrada_id::text), lower(trim(p_busca))) > 0)
      and (p_situacao = 'TODOS' or (p_situacao = 'ABERTO' and saldo > 0) or (p_situacao = 'QUITADO' and saldo = 0))
  ), limites as (
    select greatest(1, least(coalesce(p_tamanho, 10), 100)) as tamanho, count(*) as quantidade from filtradas
  ), pagina as (
    select tamanho, quantidade,
      greatest(1, least(coalesce(p_pagina, 1), greatest(1, ceil(quantidade::numeric / tamanho)::integer))) as numero
    from limites
  ), linhas as (
    select f.* from filtradas f order by data desc, entrada_id desc
    limit (select tamanho from pagina) offset (select (numero - 1)::bigint * tamanho from pagina)
  ), totais as (
    select coalesce(sum(valor_total), 0) as valor_total, coalesce(sum(valor_pago), 0) as valor_pago,
      coalesce(sum(saldo), 0) as saldo from base
  )
  select jsonb_build_object(
    'contas', coalesce((select jsonb_agg(to_jsonb(linhas) order by data desc, entrada_id desc) from linhas), '[]'::jsonb),
    'total', (select quantidade from pagina), 'pagina', (select numero from pagina),
    'totais', (select to_jsonb(totais) from totais)
  );
$$;
revoke all on function public.consultar_contas_fornecedores(uuid,text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.consultar_contas_fornecedores(uuid,text,text,integer,integer) to authenticated;

-- Escrita exclusiva pelas funções, com bloqueio do título e verificação do saldo.
create function public.registrar_pagamento_fornecedor(
  p_entrada uuid, p_data date, p_tipo text, p_valor numeric, p_chave uuid, p_observacao text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_usuario uuid;
  v_entrada public.entrada_mercadoria%rowtype;
  v_existente public.pagamento_fornecedor%rowtype;
  v_pago numeric;
  v_id uuid;
begin
  if auth.uid() is null or not public.is_gerente_ou_desenvolvedor() then
    raise exception 'Acesso restrito a gerentes.';
  end if;
  select id into v_usuario from public.usuario where auth_user_id = auth.uid() and ativo and excluido_em is null;
  select * into v_entrada from public.entrada_mercadoria where id = p_entrada for update;
  if v_usuario is null or v_entrada.id is null or not public.tem_acesso_tenant(v_entrada.tenant_id) then
    raise exception 'Entrada indisponível para esta conta.';
  end if;
  if v_entrada.status <> 'FINALIZADA' then raise exception 'Finalize a entrada antes de pagar.'; end if;
  if p_chave is null then raise exception 'Chave de registro obrigatória.'; end if;
  select * into v_existente from public.pagamento_fornecedor where chave_registro = p_chave;
  if found then
    if v_existente.entrada_id <> p_entrada or v_existente.data is distinct from p_data
      or v_existente.tipo is distinct from p_tipo or v_existente.valor is distinct from p_valor
      or v_existente.observacao is distinct from nullif(trim(p_observacao), '') then
      raise exception 'Chave de registro já utilizada com outros dados.';
    end if;
    return v_existente.id;
  end if;
  if p_data is null or p_data < (v_entrada.data at time zone 'America/Sao_Paulo')::date
    or p_data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Informe uma data entre a entrada e hoje.';
  end if;
  if p_tipo is null or p_tipo not in ('DINHEIRO','PIX','FRETE','TRANSFERENCIA','BOLETO','OUTRO') then
    raise exception 'Tipo de lançamento inválido.';
  end if;
  if p_valor is null or p_valor <= 0 or p_valor <> round(p_valor, 2) or p_valor > 9999999999999.99
    or p_valor = 'NaN'::numeric then raise exception 'Valor inválido.'; end if;
  if length(coalesce(p_observacao, '')) > 500 then raise exception 'Observação muito longa.'; end if;
  select coalesce(sum(valor), 0) into v_pago from public.pagamento_fornecedor
    where entrada_id = p_entrada and estornado_em is null;
  if p_valor > v_entrada.valor_total - v_pago then raise exception 'Valor superior ao saldo do pedido.'; end if;
  insert into public.pagamento_fornecedor(tenant_id, entrada_id, usuario_id, chave_registro, data, tipo, valor, observacao)
    values (v_entrada.tenant_id, p_entrada, v_usuario, p_chave, p_data, p_tipo, p_valor, nullif(trim(p_observacao), ''))
    returning id into v_id;
  return v_id;
end $$;

create function public.estornar_pagamento_fornecedor(p_pagamento uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_usuario uuid; v_pagamento public.pagamento_fornecedor%rowtype;
begin
  if auth.uid() is null or not public.is_gerente_ou_desenvolvedor() then
    raise exception 'Acesso restrito a gerentes.';
  end if;
  select id into v_usuario from public.usuario where auth_user_id = auth.uid() and ativo and excluido_em is null;
  select * into v_pagamento from public.pagamento_fornecedor where id = p_pagamento;
  if v_usuario is null or v_pagamento.id is null or not public.tem_acesso_tenant(v_pagamento.tenant_id) then
    raise exception 'Lançamento indisponível para esta conta.';
  end if;
  if p_motivo is null or length(trim(p_motivo)) not between 3 and 500 then
    raise exception 'Informe o motivo do estorno.';
  end if;
  perform 1 from public.entrada_mercadoria where id = v_pagamento.entrada_id for update;
  select * into v_pagamento from public.pagamento_fornecedor where id = p_pagamento for update;
  if v_pagamento.estornado_em is not null then return; end if;
  update public.pagamento_fornecedor set estornado_em = now(), estornado_por = v_usuario,
    motivo_estorno = trim(p_motivo) where id = p_pagamento;
end $$;
revoke all on function public.registrar_pagamento_fornecedor(uuid,date,text,numeric,uuid,text),
  public.estornar_pagamento_fornecedor(uuid,text) from public, anon, authenticated;
grant execute on function public.registrar_pagamento_fornecedor(uuid,date,text,numeric,uuid,text),
  public.estornar_pagamento_fornecedor(uuid,text) to authenticated;
