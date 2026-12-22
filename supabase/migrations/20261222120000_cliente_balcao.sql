-- Uma conta de balcão por loja, reservada para vendas avulsas à vista.
alter table public.cliente add column is_balcao boolean not null default false;

-- Preserve os IDs históricos. Se houver vários registros antigos, apenas o
-- primeiro ativo (ou o mais antigo) passa a ser a conta reservada.
with candidatos as (
  select id, row_number() over (
    partition by tenant_id order by ativo desc, data_criacao, id
  ) as posicao
  from public.cliente where tipo = 'BALCAO'
)
update public.cliente c set is_balcao = true, ativo = true
from candidatos x where c.id = x.id and x.posicao = 1;

create unique index cliente_balcao_por_tenant on public.cliente(tenant_id)
  where is_balcao;

insert into public.cliente(tenant_id, nome, is_balcao)
select t.id, 'Balcão', true from public.tenant t
where not exists (select 1 from public.cliente c where c.tenant_id = t.id and c.is_balcao);

-- Atualize a validação antes de remover a coluna legada.
create or replace function public.finalizar_venda(
    p_venda_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_usuario_id uuid;
    v_tenant_id uuid;
    v_venda public.venda%rowtype;
    v_cliente public.cliente%rowtype;
    v_item public.item_venda%rowtype;
    v_produto public.produto%rowtype;

    v_numero_venda bigint;
    v_numero_romaneio bigint;

    v_valor_item numeric(15,2);
    v_valor_total numeric(15,2) := 0;

    v_data_vencimento date;
begin
    if auth.uid() is null then
        raise exception 'UsuÃ¡rio nÃ£o autenticado';
    end if;

    select
        u.id,
        u.tenant_id
    into
        v_usuario_id,
        v_tenant_id
    from public.usuario u
    where u.auth_user_id = auth.uid()
      and u.ativo = true;

    if v_usuario_id is null then
        raise exception 'UsuÃ¡rio nÃ£o cadastrado ou inativo';
    end if;

    select *
    into v_venda
    from public.venda
    where id = p_venda_id
    for update;

    if v_venda.id is null then
        raise exception 'Venda nÃ£o encontrada';
    end if;

    if v_tenant_id is not null
       and v_venda.tenant_id <> v_tenant_id then
        raise exception 'Venda pertence a outro tenant';
    end if;

    if not exists (
        select 1
        from public.usuario u
        where u.id = v_venda.vendedor_id
          and u.tenant_id = v_venda.tenant_id
          and u.ativo = true
    ) then
        raise exception 'Vendedor invÃ¡lido para esta venda';
    end if;

    if v_venda.status <> 'EM_ABERTO' then
        raise exception 'Somente vendas em aberto podem ser finalizadas';
    end if;

    select *
    into v_cliente
    from public.cliente
    where id = v_venda.cliente_id
      and tenant_id = v_venda.tenant_id
      and ativo = true;

    if v_cliente.id is null then
        raise exception 'Cliente invÃ¡lido para esta venda';
    end if;

    if v_cliente.is_balcao
       and v_venda.tipo_venda <> 'AVISTA' then
        raise exception 'Cliente BalcÃ£o sÃ³ pode realizar vendas Ã  vista';
    end if;

    if v_venda.tipo_venda = 'AVISTA'
       and v_venda.forma_pagamento is null then
        raise exception 'Forma de pagamento obrigatÃ³ria para venda Ã  vista';
    end if;

    if v_venda.tipo_venda = 'PRAZO'
       and v_venda.forma_pagamento is not null then
        raise exception 'Venda a prazo nÃ£o deve possuir forma de pagamento';
    end if;

    if v_venda.tipo_venda = 'PRAZO'
       and v_venda.prazo_dias is null then
        raise exception 'Prazo Ã© obrigatÃ³rio para venda a prazo';
    end if;

    if v_venda.tipo_venda = 'AVISTA'
       and v_venda.prazo_dias is not null then
        raise exception 'Venda Ã  vista nÃ£o deve possuir prazo';
    end if;

    if v_venda.tipo_venda = 'PRAZO'
       and v_venda.prazo_dias < 0 then
        raise exception 'Prazo nÃ£o pode ser negativo';
    end if;

    if not exists (
        select 1
        from public.item_venda iv
        where iv.venda_id = p_venda_id
    ) then
        raise exception 'A venda deve possuir pelo menos um item';
    end if;

    for v_item in
        select *
        from public.item_venda
        where venda_id = p_venda_id
        order by id
    loop
        if v_item.quantidade <= 0 then
            raise exception 'A quantidade do item deve ser maior que zero';
        end if;

        if v_item.preco_unitario < 0 then
            raise exception 'O preÃ§o unitÃ¡rio nÃ£o pode ser negativo';
        end if;

        select *
        into v_produto
        from public.produto
        where id = v_item.produto_id
          and tenant_id = v_venda.tenant_id
        for update;

        if v_produto.id is null then
            raise exception 'Produto invÃ¡lido para esta venda';
        end if;

        v_valor_item :=
            round(
                v_item.quantidade * v_item.preco_unitario,
                2
            );

        update public.item_venda
        set valor_total = v_valor_item
        where id = v_item.id;

        v_valor_total :=
            v_valor_total + v_valor_item;

        update public.produto
        set quantidade_estoque =
            quantidade_estoque - v_item.quantidade
        where id = v_produto.id;

        insert into public.movimentacao_estoque (
            tenant_id,
            produto_id,
            usuario_id,
            item_venda_id,
            tipo,
            quantidade,
            saldo_anterior,
            saldo_posterior
        )
        values (
            v_venda.tenant_id,
            v_produto.id,
            v_usuario_id,
            v_item.id,
            'VENDA',
            v_item.quantidade,
            v_produto.quantidade_estoque,
            v_produto.quantidade_estoque - v_item.quantidade
        );
    end loop;

    if v_valor_total <= 0 then
        raise exception 'O valor total da venda deve ser maior que zero';
    end if;

    v_numero_venda :=
        public.obter_proximo_numero_venda(
            v_venda.tenant_id
        );

    v_numero_romaneio :=
        public.obter_proximo_numero_romaneio(
            v_venda.tenant_id
        );

    update public.venda
    set
        numero = v_numero_venda,
        valor_total = v_valor_total,
        data_atualizacao = now()
    where id = p_venda_id;

    if v_venda.tipo_venda = 'AVISTA' then

        update public.venda
        set
            valor_pago = v_valor_total,
            saldo = 0,
            status = 'PAGA'
        where id = p_venda_id;

        insert into public.pagamento (
            tenant_id,
            cliente_id,
            usuario_id,
            valor,
            forma_pagamento,
            observacao,
            status
        )
        values (
            v_venda.tenant_id,
            v_venda.cliente_id,
            v_usuario_id,
            v_valor_total,
            v_venda.forma_pagamento,
            'Pagamento referente Ã  venda ' || v_numero_venda,
            'REGISTRADO'
        );

    else

        v_data_vencimento :=
            v_venda.data_venda::date
            + v_venda.prazo_dias;

        update public.venda
        set
            valor_pago = 0,
            saldo = v_valor_total,
            data_vencimento = v_data_vencimento,
            status = 'EM_ABERTO'
        where id = p_venda_id;

        insert into public.conta_cliente (
            cliente_id,
            saldo_devedor
        )
        values (
            v_venda.cliente_id,
            v_valor_total
        )
        on conflict (cliente_id)
        do update
        set
            saldo_devedor =
                public.conta_cliente.saldo_devedor
                + excluded.saldo_devedor,
            data_atualizacao = now();

    end if;

    insert into public.romaneio (
        venda_id,
        numero
    )
    values (
        p_venda_id,
        v_numero_romaneio
    );

    return p_venda_id;
end;
$$;

alter table public.cliente drop column tipo;
drop type public.tipo_cliente;

create function public.criar_cliente_balcao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.cliente(tenant_id, nome, is_balcao)
  values (new.id, 'Balcão', true);
  return new;
end;
$$;
revoke all on function public.criar_cliente_balcao() from public, anon, authenticated;
create trigger tenant_criar_cliente_balcao after insert on public.tenant
for each row execute function public.criar_cliente_balcao();

create function public.proteger_cliente_balcao() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.is_balcao then raise exception 'A conta de balcão não pode ser excluída'; end if;
    return old;
  end if;
  if new.is_balcao is distinct from old.is_balcao
     or (old.is_balcao and (new.id <> old.id or new.tenant_id <> old.tenant_id or not new.ativo)) then
    raise exception 'A conta de balcão é reservada para vendas avulsas';
  end if;
  return new;
end;
$$;
create trigger cliente_proteger_balcao before update or delete on public.cliente
for each row execute function public.proteger_cliente_balcao();
-- A criação de clientes comuns não pode reservar outra conta.
revoke all on function public.finalizar_venda(uuid) from public, anon, authenticated;
