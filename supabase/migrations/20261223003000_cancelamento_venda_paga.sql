create or replace function public.cancelar_venda(
  p_venda_id uuid,
  p_motivo text,
  p_confirma_estorno boolean,
  p_confirma_estoque boolean
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ator public.usuario%rowtype;
  v_venda public.venda%rowtype;
  v_pagamento public.pagamento%rowtype;
  v_item public.item_venda%rowtype;
  v_produto public.produto%rowtype;
  v_valor_aplicado_venda numeric(15,2);
  v_valor_aplicado_outros numeric(15,2);
  v_valor_estornado numeric(15,2);
  v_total_estornado numeric(15,2) := 0;
  v_aplicacoes_antes jsonb;
  v_aplicacoes_depois jsonb;
  v_valor_anterior jsonb;
  v_valor_novo jsonb;
  v_pagamentos_estornados jsonb := '[]'::jsonb;
begin
  select * into v_ator
  from public.usuario
  where auth_user_id=auth.uid() and ativo and excluido_em is null;
  if auth.uid() is null or v_ator.id is null
    or v_ator.perfil not in ('GERENTE','DESENVOLVEDOR') then
    raise exception 'Apenas gerentes e desenvolvedores podem cancelar vendas.';
  end if;
  if p_motivo is null or length(trim(p_motivo)) not between 3 and 2000 then
    raise exception 'Informe um motivo de 3 a 2000 caracteres.';
  end if;

  perform c.id
  from public.cliente c
  join public.venda v on v.cliente_id=c.id
  where v.id=p_venda_id and public.tem_acesso_tenant(v.tenant_id)
  for update of c;
  if not found then raise exception 'Venda não encontrada ou sem acesso.'; end if;

  select * into v_venda from public.venda where id=p_venda_id for update;
  if v_venda.id is null or not public.tem_acesso_tenant(v_venda.tenant_id) then
    raise exception 'Venda não encontrada ou sem acesso.';
  end if;
  if v_venda.status='CANCELADA' then return v_venda.id; end if;
  if not exists(select 1 from public.romaneio where venda_id=v_venda.id) then
    raise exception 'Somente vendas finalizadas com romaneio podem ser canceladas.';
  end if;
  if exists(
    select 1 from public.devolucao
    where venda_id=v_venda.id and status='REGISTRADA'
  ) then
    raise exception 'Não é possível cancelar uma venda que já possui devolução registrada.';
  end if;
  if p_confirma_estoque is distinct from true then
    raise exception 'Confirme que os produtos foram recebidos e retornarão ao estoque.';
  end if;
  if v_venda.valor_pago>0 and p_confirma_estorno is distinct from true then
    raise exception 'Cancelamento disponível após confirmar o estorno do valor recebido.';
  end if;

  for v_pagamento in
    select p.*
    from public.pagamento p
    where p.tenant_id=v_venda.tenant_id
      and p.cliente_id=v_venda.cliente_id
      and p.status='REGISTRADO'
      and (
        exists(
          select 1 from public.pagamento_aplicacao a
          where a.pagamento_id=p.id and a.venda_id=v_venda.id
        )
        or (
          v_venda.tipo_venda='AVISTA'
          and p.observacao='Pagamento referente à venda ' || v_venda.numero::text
          and not exists(
            select 1 from public.pagamento_aplicacao a
            where a.pagamento_id=p.id
          )
        )
      )
    order by p.id
    for update
  loop
    select coalesce(sum(a.valor_aplicado),0)
    into v_valor_aplicado_venda
    from public.pagamento_aplicacao a
    where a.pagamento_id=v_pagamento.id and a.venda_id=v_venda.id;

    select coalesce(sum(a.valor_aplicado),0)
    into v_valor_aplicado_outros
    from public.pagamento_aplicacao a
    where a.pagamento_id=v_pagamento.id and a.venda_id<>v_venda.id;

    if v_valor_aplicado_venda=0
      and v_venda.tipo_venda='AVISTA'
      and v_pagamento.observacao='Pagamento referente à venda ' || v_venda.numero::text then
      v_valor_aplicado_venda := v_pagamento.valor;
    end if;

    if v_valor_aplicado_venda<=0
      or v_valor_aplicado_venda+v_valor_aplicado_outros<>v_pagamento.valor then
      raise exception 'O recebimento % possui aplicações inconsistentes; concilie-o antes de cancelar.', v_pagamento.id;
    end if;

    select coalesce(
      jsonb_agg(jsonb_build_object(
        'venda_id',a.venda_id,
        'valor_aplicado',a.valor_aplicado
      ) order by a.venda_id),
      '[]'::jsonb
    )
    into v_aplicacoes_antes
    from public.pagamento_aplicacao a
    where a.pagamento_id=v_pagamento.id;

    v_valor_anterior := jsonb_build_object(
      'valor',v_pagamento.valor,
      'status',v_pagamento.status,
      'aplicacoes',v_aplicacoes_antes
    );

    if v_valor_aplicado_outros=0 then
      update public.pagamento
      set status='CANCELADO'
      where id=v_pagamento.id
      returning * into v_pagamento;
    else
      delete from public.pagamento_aplicacao
      where pagamento_id=v_pagamento.id and venda_id=v_venda.id;
      update public.pagamento
      set valor=v_valor_aplicado_outros
      where id=v_pagamento.id
      returning * into v_pagamento;
    end if;

    select coalesce(
      jsonb_agg(jsonb_build_object(
        'venda_id',a.venda_id,
        'valor_aplicado',a.valor_aplicado
      ) order by a.venda_id),
      '[]'::jsonb
    )
    into v_aplicacoes_depois
    from public.pagamento_aplicacao a
    where a.pagamento_id=v_pagamento.id;

    v_valor_novo := jsonb_build_object(
      'valor',v_pagamento.valor,
      'status',v_pagamento.status,
      'aplicacoes',v_aplicacoes_depois
    );

    insert into public.movimentacao_correcao(
      tenant_id,entidade,entidade_id,usuario_id,motivo,valor_anterior,valor_novo
    )
    values(
      v_venda.tenant_id,
      'recebimento',
      v_pagamento.id,
      v_ator.id,
      left('Estorno ao cancelar a venda #' || v_venda.numero::text || ': ' || trim(p_motivo),2000),
      v_valor_anterior,
      v_valor_novo
    );

    v_valor_estornado := v_valor_aplicado_venda;
    v_total_estornado := v_total_estornado+v_valor_estornado;
    v_pagamentos_estornados := v_pagamentos_estornados || jsonb_build_array(
      jsonb_build_object(
        'pagamento_id',v_pagamento.id,
        'valor_estornado',v_valor_estornado,
        'valor_ativo_restante',v_pagamento.valor,
        'status',v_pagamento.status
      )
    );
  end loop;

  if v_total_estornado<>v_venda.valor_pago then
    raise exception 'Os recebimentos conciliados (%) não correspondem ao valor pago da venda (%); concilie os lançamentos antes de cancelar.',
      v_total_estornado,v_venda.valor_pago;
  end if;

  for v_item in
    select * from public.item_venda
    where venda_id=v_venda.id
    order by produto_id,id
  loop
    select * into v_produto
    from public.produto
    where id=v_item.produto_id and tenant_id=v_venda.tenant_id
    for update;
    if v_produto.id is null then
      raise exception 'Produto inválido para esta loja.';
    end if;
    update public.produto
    set quantidade_estoque=quantidade_estoque+v_item.quantidade
    where id=v_produto.id;
    insert into public.movimentacao_estoque(
      tenant_id,produto_id,usuario_id,item_venda_id,tipo,quantidade,saldo_anterior,saldo_posterior
    )
    values(
      v_venda.tenant_id,v_produto.id,v_ator.id,v_item.id,'CANCELAMENTO',v_item.quantidade,
      v_produto.quantidade_estoque,v_produto.quantidade_estoque+v_item.quantidade
    );
  end loop;

  update public.venda
  set status='CANCELADA',valor_pago=0,saldo=0,data_atualizacao=now()
  where id=v_venda.id;
  update public.conta_cliente
  set saldo_devedor=(
      select coalesce(sum(saldo),0)
      from public.venda
      where cliente_id=v_venda.cliente_id
        and tenant_id=v_venda.tenant_id
        and status<>'CANCELADA'
    ),
    data_atualizacao=now()
  where cliente_id=v_venda.cliente_id;

  insert into public.historico(
    tenant_id,usuario_id,entidade,entidade_id,tipo_operacao,descricao,valor_anterior,valor_novo
  )
  values(
    v_venda.tenant_id,
    v_ator.id,
    'venda',
    v_venda.id,
    'CANCELAMENTO',
    trim(p_motivo),
    jsonb_build_object(
      'status',v_venda.status,
      'valor_total',v_venda.valor_total,
      'valor_pago',v_venda.valor_pago,
      'saldo',v_venda.saldo
    ),
    jsonb_build_object(
      'status','CANCELADA',
      'valor_pago',0,
      'saldo',0,
      'pagamentos_estornados',v_pagamentos_estornados
    )
  );
  return v_venda.id;
end
$$;

-- Clientes antigos continuam podendo cancelar vendas sem recebimentos.
create or replace function public.cancelar_venda(p_venda_id uuid,p_motivo text)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select public.cancelar_venda(p_venda_id,p_motivo,false,true)
$$;

revoke all on function public.cancelar_venda(uuid,text) from public,anon;
revoke all on function public.cancelar_venda(uuid,text,boolean,boolean) from public,anon;
grant execute on function public.cancelar_venda(uuid,text) to authenticated;
grant execute on function public.cancelar_venda(uuid,text,boolean,boolean) to authenticated;
