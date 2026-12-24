alter table public.movimentacao_estoque
  drop constraint movimentacao_origem_check;

alter table public.movimentacao_estoque
  add constraint movimentacao_origem_check check (
    (tipo = 'ENTRADA' and item_entrada_id is not null
      and item_venda_id is null and item_devolucao_id is null)
    or (tipo = 'VENDA' and item_venda_id is not null
      and item_entrada_id is null and item_devolucao_id is null)
    or (tipo = 'CANCELAMENTO' and item_venda_id is not null
      and item_entrada_id is null and item_devolucao_id is null)
    or (tipo = 'CANCELAMENTO' and item_entrada_id is not null
      and item_venda_id is null and item_devolucao_id is null)
    or (tipo = 'DEVOLUCAO' and item_devolucao_id is not null
      and item_entrada_id is null and item_venda_id is null)
    or (tipo = 'AJUSTE' and item_entrada_id is null
      and item_venda_id is null and item_devolucao_id is null)
  );

create table public.estoque_reposicao_pendente (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete restrict,
  produto_id uuid not null references public.produto(id) on delete restrict,
  entrada_cancelada_id uuid not null references public.entrada_mercadoria(id) on delete restrict,
  item_entrada_id uuid not null unique references public.item_entrada(id) on delete restrict,
  quantidade_reposicao numeric(15,3) not null,
  quantidade_atendida numeric(15,3) not null default 0,
  criado_por uuid not null references public.usuario(id) on delete restrict,
  criado_em timestamptz not null default now(),
  constraint estoque_reposicao_quantidade_check check (
    quantidade_reposicao > 0
    and quantidade_atendida >= 0
    and quantidade_atendida <= quantidade_reposicao
  )
);

create index estoque_reposicao_pendente_produto_idx
  on public.estoque_reposicao_pendente(tenant_id, produto_id, criado_em)
  where quantidade_atendida < quantidade_reposicao;

alter table public.estoque_reposicao_pendente enable row level security;
revoke all on public.estoque_reposicao_pendente from public, anon, authenticated;
grant select on public.estoque_reposicao_pendente to authenticated;
create policy estoque_reposicao_pendente_leitura
  on public.estoque_reposicao_pendente
  for select to authenticated
  using (
    public.tem_acesso_tenant(tenant_id)
    and public.is_gerente_ou_desenvolvedor()
  );

create function public.consumir_reposicao_pendente_entrada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quantidade_restante numeric(15,3) := new.quantidade;
  v_pendencia public.estoque_reposicao_pendente%rowtype;
  v_quantidade_atendida numeric(15,3);
begin
  for v_pendencia in
    select *
    from public.estoque_reposicao_pendente
    where tenant_id = new.tenant_id
      and produto_id = new.produto_id
      and quantidade_atendida < quantidade_reposicao
    order by criado_em, id
    for update
  loop
    exit when v_quantidade_restante <= 0;
    v_quantidade_atendida := least(
      v_quantidade_restante,
      v_pendencia.quantidade_reposicao - v_pendencia.quantidade_atendida
    );
    update public.estoque_reposicao_pendente
    set quantidade_atendida = quantidade_atendida + v_quantidade_atendida
    where id = v_pendencia.id;
    v_quantidade_restante := v_quantidade_restante - v_quantidade_atendida;
  end loop;
  return new;
end
$$;

revoke all on function public.consumir_reposicao_pendente_entrada() from public, anon, authenticated;
create trigger movimentacao_entrada_consumir_reposicao
  after insert on public.movimentacao_estoque
  for each row
  when (new.tipo = 'ENTRADA' and new.item_entrada_id is not null)
  execute function public.consumir_reposicao_pendente_entrada();

create function public.cancelar_entrada_fornecedor(
  p_entrada_id uuid,
  p_motivo text,
  p_confirma_estorno boolean,
  p_confirma_retirada boolean,
  p_valor_estorno_esperado numeric
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario_id uuid;
  v_entrada public.entrada_mercadoria%rowtype;
  v_item public.item_entrada%rowtype;
  v_produto public.produto%rowtype;
  v_valor_estornado numeric(15,2);
  v_estoque_disponivel numeric(15,3);
  v_quantidade_retirada numeric(15,3);
  v_quantidade_pendente numeric(15,3);
  v_itens jsonb := '[]'::jsonb;
  v_cancelada_em timestamptz := now();
  v_resultado jsonb;
begin
  if auth.uid() is null or not public.is_gerente_ou_desenvolvedor() then
    raise exception 'Acesso restrito a gerentes.';
  end if;
  select id into v_usuario_id
  from public.usuario
  where auth_user_id = auth.uid() and ativo and excluido_em is null;
  if v_usuario_id is null then
    raise exception 'Usuário ativo não encontrado.';
  end if;
  if p_motivo is null or length(trim(p_motivo)) not between 3 and 500 then
    raise exception 'Informe o motivo do cancelamento (de 3 a 500 caracteres).';
  end if;
  if p_valor_estorno_esperado is null or p_valor_estorno_esperado < 0
    or p_valor_estorno_esperado <> round(p_valor_estorno_esperado, 2) then
    raise exception 'A prévia dos pagamentos ao fornecedor é inválida.';
  end if;
  if p_confirma_retirada is distinct from true then
    raise exception 'Confirme a retirada do estoque disponível.';
  end if;

  select * into v_entrada
  from public.entrada_mercadoria
  where id = p_entrada_id
  for update;
  if v_entrada.id is null or not public.tem_acesso_tenant(v_entrada.tenant_id) then
    raise exception 'Entrada indisponível para esta conta.';
  end if;
  if v_entrada.status <> 'FINALIZADA' then
    raise exception 'Somente entradas finalizadas podem ser canceladas.';
  end if;
  if not exists (
    select 1 from public.item_entrada where entrada_id = v_entrada.id
  ) then
    raise exception 'A entrada não possui itens para cancelar.';
  end if;

  select coalesce(sum(valor), 0)::numeric(15,2)
  into v_valor_estornado
  from public.pagamento_fornecedor
  where entrada_id = v_entrada.id and estornado_em is null;
  if v_valor_estornado <> p_valor_estorno_esperado then
    raise exception 'Os pagamentos mudaram desde a prévia. Atualize e revise os valores antes de cancelar.';
  end if;
  if v_valor_estornado > 0 and p_confirma_estorno is distinct from true then
    raise exception 'Confirme a devolução ou o crédito dos pagamentos ao fornecedor.';
  end if;

  for v_item in
    select *
    from public.item_entrada
    where entrada_id = v_entrada.id
    order by produto_id, id
    for update
  loop
    select * into v_produto
    from public.produto
    where id = v_item.produto_id
      and tenant_id = v_entrada.tenant_id
    for update;
    if v_produto.id is null then
      raise exception 'Produto da entrada indisponível para esta loja.';
    end if;

    v_estoque_disponivel := greatest(v_produto.quantidade_estoque, 0);
    v_quantidade_retirada := least(v_estoque_disponivel, v_item.quantidade);
    v_quantidade_pendente := v_item.quantidade - v_quantidade_retirada;

    update public.produto
    set quantidade_estoque = quantidade_estoque - v_quantidade_retirada
    where id = v_produto.id;

    if v_quantidade_retirada > 0 then
      insert into public.movimentacao_estoque (
        tenant_id, produto_id, usuario_id, item_entrada_id, tipo,
        quantidade, saldo_anterior, saldo_posterior
      ) values (
        v_entrada.tenant_id, v_produto.id, v_usuario_id, v_item.id, 'CANCELAMENTO',
        v_quantidade_retirada, v_produto.quantidade_estoque,
        v_produto.quantidade_estoque - v_quantidade_retirada
      );
    end if;

    if v_quantidade_pendente > 0 then
      insert into public.estoque_reposicao_pendente (
        tenant_id, produto_id, entrada_cancelada_id, item_entrada_id,
        quantidade_reposicao, criado_por
      ) values (
        v_entrada.tenant_id, v_produto.id, v_entrada.id, v_item.id,
        v_quantidade_pendente, v_usuario_id
      );
    end if;

    v_itens := v_itens || jsonb_build_array(jsonb_build_object(
      'item_entrada_id', v_item.id,
      'produto_id', v_produto.id,
      'produto', v_produto.nome,
      'unidade', v_produto.unidade,
      'quantidade_original', v_item.quantidade,
      'quantidade_retirada', v_quantidade_retirada,
      'quantidade_pendente', v_quantidade_pendente
    ));
  end loop;

  update public.pagamento_fornecedor
  set estornado_em = v_cancelada_em,
      estornado_por = v_usuario_id,
      motivo_estorno = trim(p_motivo)
  where entrada_id = v_entrada.id and estornado_em is null;

  update public.entrada_mercadoria
  set status = 'CANCELADA'
  where id = v_entrada.id;

  v_resultado := jsonb_build_object(
    'entrada_id', v_entrada.id,
    'valor_estornado', v_valor_estornado,
    'itens', v_itens,
    'cancelada_em', v_cancelada_em
  );

  insert into public.historico (
    tenant_id, usuario_id, entidade, entidade_id, tipo_operacao,
    descricao, valor_anterior, valor_novo
  ) values (
    v_entrada.tenant_id, v_usuario_id, 'entrada_mercadoria', v_entrada.id,
    'CANCELAMENTO', trim(p_motivo),
    jsonb_build_object(
      'status', v_entrada.status,
      'valor_total', v_entrada.valor_total,
      'pagamentos_ativos', v_valor_estornado
    ),
    jsonb_build_object(
      'status', 'CANCELADA',
      'valor_total', v_entrada.valor_total,
      'valor_estornado', v_valor_estornado,
      'itens', v_itens,
      'cancelada_em', v_cancelada_em
    )
  );

  return v_resultado;
end
$$;

revoke all on function public.cancelar_entrada_fornecedor(uuid,text,boolean,boolean,numeric)
  from public, anon, authenticated;
grant execute on function public.cancelar_entrada_fornecedor(uuid,text,boolean,boolean,numeric)
  to authenticated;

create or replace function public.listar_movimentacoes(
  p_tenant uuid,
  p_tipo text default null,
  p_busca text default '',
  p_pagina integer default 1,
  p_tamanho integer default 50
) returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  resultado jsonb;
begin
  if not public.is_gerente_ou_desenvolvedor()
    or (p_tenant is null and not public.is_desenvolvedor())
    or (p_tenant is not null and not public.tem_acesso_tenant(p_tenant)) then
    raise exception 'Acesso restrito.';
  end if;
  if p_pagina is null or p_pagina < 1 or p_tamanho is null or p_tamanho not between 1 and 100 then
    raise exception 'Paginação inválida.';
  end if;
  if p_tipo is not null and p_tipo not in (
    'venda', 'recebimento', 'entrada', 'pagamento-fornecedor', 'estorno-fornecedor',
    'devolucao', 'cancelamento', 'cancelamento-entrada', 'correcao'
  ) then
    raise exception 'Tipo de movimentação inválido.';
  end if;

  with eventos as (
    select v.tenant_id, v.id, 'venda'::text as tipo, v.data_venda as data,
      coalesce(c.nome, 'Cliente') as nome, v.valor_total as valor, v.status::text as status
    from public.venda v left join public.cliente c on c.id=v.cliente_id
    where p_tenant is null or v.tenant_id=p_tenant

    union all

    select p.tenant_id, p.id, 'recebimento', p.data, coalesce(c.nome, 'Cliente'),
      p.valor, p.status::text
    from public.pagamento p left join public.cliente c on c.id=p.cliente_id
    where p_tenant is null or p.tenant_id=p_tenant

    union all

    select e.tenant_id, e.id, 'entrada', e.data, coalesce(f.nome, 'Fornecedor'),
      e.valor_total, e.status::text
    from public.entrada_mercadoria e left join public.fornecedor f on f.id=e.fornecedor_id
    where (p_tenant is null or e.tenant_id=p_tenant) and e.status <> 'CANCELADA'

    union all

    select pf.tenant_id, pf.id, 'pagamento-fornecedor',
      pf.data::timestamp at time zone 'America/Sao_Paulo', coalesce(f.nome, 'Fornecedor'),
      pf.valor, case when pf.estornado_em is null then 'REGISTRADO' else 'ESTORNADO' end
    from public.pagamento_fornecedor pf
    join public.entrada_mercadoria e on e.id=pf.entrada_id
    left join public.fornecedor f on f.id=e.fornecedor_id
    where p_tenant is null or pf.tenant_id=p_tenant

    union all

    select pf.tenant_id, pf.id, 'estorno-fornecedor', pf.estornado_em,
      coalesce(f.nome, 'Fornecedor'), pf.valor, 'ESTORNADO'
    from public.pagamento_fornecedor pf
    join public.entrada_mercadoria e on e.id=pf.entrada_id
    left join public.fornecedor f on f.id=e.fornecedor_id
    where pf.estornado_em is not null and (p_tenant is null or pf.tenant_id=p_tenant)

    union all

    select d.tenant_id, d.id, 'devolucao', d.data, coalesce(c.nome, 'Cliente'),
      d.valor_total, d.status::text
    from public.devolucao d
    join public.venda v on v.id=d.venda_id
    left join public.cliente c on c.id=v.cliente_id
    where p_tenant is null or d.tenant_id=p_tenant

    union all

    select h.tenant_id, h.id, 'cancelamento', h.data_hora, coalesce(c.nome, 'Venda cancelada'),
      coalesce(v.valor_total, 0), 'CANCELADA'
    from public.historico h
    left join public.venda v on v.id=h.entidade_id
    left join public.cliente c on c.id=v.cliente_id
    where h.entidade='venda' and h.tipo_operacao='CANCELAMENTO'
      and (p_tenant is null or h.tenant_id=p_tenant)

    union all

    select h.tenant_id, h.id, 'cancelamento-entrada', h.data_hora,
      coalesce(f.nome, 'Entrada cancelada'), coalesce(e.valor_total, 0), 'CANCELADA'
    from public.historico h
    left join public.entrada_mercadoria e on e.id=h.entidade_id
    left join public.fornecedor f on f.id=e.fornecedor_id
    where h.entidade='entrada_mercadoria' and h.tipo_operacao='CANCELAMENTO'
      and (p_tenant is null or h.tenant_id=p_tenant)

    union all

    select mc.tenant_id, mc.id, 'correcao', mc.criado_em,
      'Correção de ' || mc.entidade, 0::numeric, 'CORRIGIDO'
    from public.movimentacao_correcao mc
    where p_tenant is null or mc.tenant_id=p_tenant
  ), filtrados as (
    select e.* from eventos e
    where (p_tipo is null or e.tipo=p_tipo)
      and (
        nullif(trim(p_busca), '') is null
        or pg_catalog.strpos(pg_catalog.lower(pg_catalog.concat_ws(' ', e.nome, e.tipo, e.status, e.id::text)),
          pg_catalog.lower(trim(p_busca))) > 0
      )
  )
  select jsonb_build_object(
    'itens', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.data desc, p.id desc, p.tipo)
      from (
        select f.id, f.tipo, f.data, f.nome, f.valor, f.status, f.tenant_id
        from filtrados f
        order by f.data desc, f.id desc, f.tipo
        limit p_tamanho offset (p_pagina-1)*p_tamanho
      ) p
    ), '[]'::jsonb),
    'total', (select count(*) from filtrados)
  ) into resultado;
  return resultado;
end
$$;

revoke all on function public.listar_movimentacoes(uuid,text,text,integer,integer)
  from public, anon;
grant execute on function public.listar_movimentacoes(uuid,text,text,integer,integer)
  to authenticated;
