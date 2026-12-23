create table public.movimentacao_correcao (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant(id) on delete restrict,
  entidade text not null check (entidade in (
    'venda', 'recebimento', 'entrada', 'pagamento-fornecedor', 'devolucao', 'cancelamento'
  )),
  entidade_id uuid not null,
  usuario_id uuid references public.usuario(id) on delete restrict,
  motivo text not null check (length(trim(motivo)) between 3 and 2000),
  valor_anterior jsonb not null,
  valor_novo jsonb not null,
  criado_em timestamptz not null default now()
);

create index movimentacao_correcao_entidade_idx
  on public.movimentacao_correcao(tenant_id, entidade, entidade_id, criado_em desc);
alter table public.movimentacao_correcao
  alter column usuario_id set not null;

alter table public.movimentacao_correcao enable row level security;
create policy movimentacao_correcao_select on public.movimentacao_correcao
  for select to authenticated
  using (public.is_gerente_ou_desenvolvedor() and public.tem_acesso_tenant(tenant_id));
revoke all on public.movimentacao_correcao from public, anon, authenticated;
grant select on public.movimentacao_correcao to authenticated;

create function inflow_private.bloquear_alteracao_auditoria_movimentacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'O histórico de correções é imutável.';
end
$$;
revoke all on function inflow_private.bloquear_alteracao_auditoria_movimentacao() from public,anon,authenticated;
create trigger movimentacao_correcao_immutable
before update or delete on public.movimentacao_correcao
for each row execute function inflow_private.bloquear_alteracao_auditoria_movimentacao();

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
    'devolucao', 'cancelamento', 'correcao'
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
    where p_tenant is null or e.tenant_id=p_tenant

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

revoke all on function public.listar_movimentacoes(uuid,text,text,integer,integer) from public, anon;
grant execute on function public.listar_movimentacoes(uuid,text,text,integer,integer) to authenticated;

create function public.corrigir_pagamento_cliente(
  p_pagamento uuid,
  p_valor numeric,
  p_forma text,
  p_data timestamptz,
  p_pix_destino text,
  p_observacao text,
  p_motivo text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario public.usuario%rowtype;
  v_pagamento public.pagamento%rowtype;
  v_cliente public.cliente%rowtype;
  v_venda public.venda%rowtype;
  v_venda_legada uuid;
  v_aplicacao public.pagamento_aplicacao%rowtype;
  v_before jsonb;
  v_after jsonb;
  v_aplicacoes jsonb := '[]'::jsonb;
  v_novas_aplicacoes jsonb := '[]'::jsonb;
  v_saldo_total numeric(15,2);
  v_saldo_selecionado numeric(15,2);
  v_restante numeric(15,2);
  v_aplicar numeric(15,2);
  v_fifo boolean;
begin
  select * into v_usuario from public.usuario
  where auth_user_id=auth.uid() and ativo and excluido_em is null;
  if auth.uid() is null or v_usuario.id is null
    or v_usuario.perfil not in ('GERENTE','DESENVOLVEDOR') then
    raise exception 'Acesso restrito a gerentes e desenvolvedores.';
  end if;
  if p_motivo is null or length(trim(p_motivo)) not between 3 and 2000 then
    raise exception 'Informe o motivo da correção.';
  end if;
  if p_valor is null or p_valor::text in ('NaN','Infinity','-Infinity')
    or p_valor <= 0 or p_valor <> round(p_valor,2) then
    raise exception 'Informe um valor positivo com até duas casas decimais.';
  end if;
  if p_forma is null or p_forma not in ('PIX','DINHEIRO','CARTAO','TRANSFERENCIA','CHEQUE') then
    raise exception 'Forma de pagamento inválida.';
  end if;
  if p_forma='PIX' then
    if p_pix_destino is null or length(trim(p_pix_destino)) not between 1 and 200 then
      raise exception 'Selecione a conta/chave Pix que recebeu o valor.';
    end if;
  elsif p_pix_destino is not null then
    raise exception 'Destino Pix só pode ser informado para recebimentos Pix.';
  end if;
  if p_data is null or not isfinite(p_data) or p_data > now()+interval '1 minute' then
    raise exception 'Data de pagamento inválida ou futura.';
  end if;
  if length(coalesce(p_observacao,'')) > 2000 then raise exception 'Observação muito longa.'; end if;

  select * into v_pagamento from public.pagamento where id=p_pagamento for update;
  if v_pagamento.id is null or not public.tem_acesso_tenant(v_pagamento.tenant_id) then
    raise exception 'Recebimento não encontrado ou sem acesso.';
  end if;
  if v_pagamento.status <> 'REGISTRADO' then
    raise exception 'Somente recebimentos registrados podem ser corrigidos.';
  end if;
  select * into v_cliente from public.cliente where id=v_pagamento.cliente_id for update;
  if v_cliente.id is null or v_cliente.tenant_id <> v_pagamento.tenant_id then
    raise exception 'Cliente do recebimento inválido.';
  end if;

  perform v.id from public.venda v
  where v.cliente_id=v_pagamento.cliente_id and v.tenant_id=v_pagamento.tenant_id
  order by v.data_venda,v.id for update;

  select jsonb_build_object(
    'valor',v_pagamento.valor,'forma',v_pagamento.forma_pagamento,'data',v_pagamento.data,
    'pix_destino',v_pagamento.pix_destino,'observacao',v_pagamento.observacao,'status',v_pagamento.status,
    'venda_referencia_id',v_pagamento.venda_referencia_id,
    'aplicacoes',coalesce(jsonb_agg(jsonb_build_object(
      'venda_id',pa.venda_id,'valor_aplicado',pa.valor_aplicado
    ) order by pa.venda_id) filter (where pa.id is not null),'[]'::jsonb)
  ) into v_before
  from public.pagamento p
  left join public.pagamento_aplicacao pa on pa.pagamento_id=p.id
  where p.id=p_pagamento
  group by p.id;

  for v_aplicacao in
    select * from public.pagamento_aplicacao where pagamento_id=p_pagamento order by venda_id,id
  loop
    update public.venda set
      valor_pago=valor_pago-v_aplicacao.valor_aplicado,
      saldo=saldo+v_aplicacao.valor_aplicado,
      status=case
        when saldo+v_aplicacao.valor_aplicado=0 then 'PAGA'::public.status_venda
        when data_vencimento<(now() at time zone 'America/Sao_Paulo')::date then 'VENCIDA'::public.status_venda
        else 'EM_ABERTO'::public.status_venda
      end,
      data_atualizacao=now()
    where id=v_aplicacao.venda_id and tenant_id=v_pagamento.tenant_id;
    v_aplicacoes := v_aplicacoes || jsonb_build_array(jsonb_build_object(
      'venda_id',v_aplicacao.venda_id,'valor_aplicado',v_aplicacao.valor_aplicado
    ));
  end loop;
  delete from public.pagamento_aplicacao where pagamento_id=p_pagamento;

  if jsonb_array_length(v_aplicacoes)=0 and v_pagamento.venda_referencia_id is null then
    select v.id into v_venda_legada
    from public.venda v
    where v.tenant_id=v_pagamento.tenant_id
      and v.cliente_id=v_pagamento.cliente_id
      and v.tipo_venda='AVISTA'
      and v.status='PAGA'
      and v.saldo=0
      and v.valor_total=v_pagamento.valor
      and v.valor_pago>=v_pagamento.valor
      and v_pagamento.observacao='Pagamento referente à venda ' || v.numero::text
    order by v.data_venda,v.id
    limit 1;
    if v_venda_legada is not null then
      update public.venda set
        valor_pago=greatest(0,valor_pago-v_pagamento.valor),
        saldo=least(valor_total,saldo+v_pagamento.valor),
        status=case
          when saldo+v_pagamento.valor=0 then 'PAGA'::public.status_venda
          when data_vencimento<(now() at time zone 'America/Sao_Paulo')::date then 'VENCIDA'::public.status_venda
          else 'EM_ABERTO'::public.status_venda
        end,
        data_atualizacao=now()
      where id=v_venda_legada and tenant_id=v_pagamento.tenant_id;
      v_aplicacoes := v_aplicacoes || jsonb_build_array(jsonb_build_object(
        'venda_id',v_venda_legada,'valor_aplicado',v_pagamento.valor
      ));
      v_pagamento.venda_referencia_id := v_venda_legada;
    end if;
  end if;
  v_before := jsonb_set(v_before,'{aplicacoes}',v_aplicacoes,true);

  select coalesce(sum(saldo),0) into v_saldo_total from public.venda
  where cliente_id=v_pagamento.cliente_id and tenant_id=v_pagamento.tenant_id
    and saldo>0 and status in ('EM_ABERTO','VENCIDA');
  if p_valor > v_saldo_total then
    raise exception 'O novo valor supera o saldo disponível. Corrija ou direcione os recebimentos relacionados primeiro.';
  end if;

  if v_pagamento.venda_referencia_id is not null then
    select saldo into v_saldo_selecionado from public.venda
    where id=v_pagamento.venda_referencia_id and cliente_id=v_pagamento.cliente_id
      and tenant_id=v_pagamento.tenant_id and saldo>0 and status in ('EM_ABERTO','VENCIDA');
  end if;
  v_fifo := v_pagamento.venda_referencia_id is null
    or p_valor > coalesce(v_saldo_selecionado,0);
  v_restante := p_valor;
  for v_venda in
    select * from public.venda
    where cliente_id=v_pagamento.cliente_id and tenant_id=v_pagamento.tenant_id
      and saldo>0 and status in ('EM_ABERTO','VENCIDA')
      and (v_fifo or id=v_pagamento.venda_referencia_id)
    order by data_venda,id
  loop
    exit when v_restante=0;
    if v_venda.data_venda > p_data then
      raise exception 'A data do recebimento não pode ser anterior às compras que ele abate.';
    end if;
    v_aplicar := least(v_restante,v_venda.saldo);
    insert into public.pagamento_aplicacao(pagamento_id,venda_id,valor_aplicado)
      values(p_pagamento,v_venda.id,v_aplicar);
    update public.venda set
      valor_pago=valor_pago+v_aplicar,
      saldo=saldo-v_aplicar,
      status=case when saldo-v_aplicar=0 then 'PAGA'::public.status_venda
        when data_vencimento<(now() at time zone 'America/Sao_Paulo')::date then 'VENCIDA'::public.status_venda
        else 'EM_ABERTO'::public.status_venda end,
      data_atualizacao=now()
    where id=v_venda.id;
    v_novas_aplicacoes := v_novas_aplicacoes || jsonb_build_array(jsonb_build_object(
      'venda_id',v_venda.id,'valor_aplicado',v_aplicar
    ));
    v_restante := v_restante-v_aplicar;
  end loop;
  if v_restante<>0 then raise exception 'Saldo alterado durante a correção. Recarregue e tente novamente.'; end if;

  if p_forma='PIX' and not exists(
    select 1 from public.tenant_pix_conta c
    where c.tenant_id=v_pagamento.tenant_id and c.pix_key=trim(p_pix_destino)
  ) and not exists(
    select 1 from public.tenant t
    where t.id=v_pagamento.tenant_id and t.pix_key=trim(p_pix_destino)
  ) then
    raise exception 'A chave Pix selecionada não pertence a esta loja.';
  end if;
  update public.pagamento set valor=p_valor, forma_pagamento=p_forma::public.forma_pagamento,
    data=p_data, pix_destino=case when p_forma='PIX' then trim(p_pix_destino) else null end,
    venda_referencia_id=v_pagamento.venda_referencia_id,
    observacao=nullif(trim(p_observacao),'')
  where id=p_pagamento;
  update public.conta_cliente set saldo_devedor=(
    select coalesce(sum(saldo),0) from public.venda
    where cliente_id=v_pagamento.cliente_id and tenant_id=v_pagamento.tenant_id and status<>'CANCELADA'
  ),data_atualizacao=now() where cliente_id=v_pagamento.cliente_id;

  select jsonb_build_object(
    'valor',p.valor,'forma',p.forma_pagamento,'data',p.data,'pix_destino',p.pix_destino,'observacao',p.observacao,
    'status',p.status,'venda_referencia_id',p.venda_referencia_id,
    'aplicacoes',v_novas_aplicacoes
  ) into v_after from public.pagamento p where p.id=p_pagamento;
  insert into public.movimentacao_correcao(
    tenant_id,entidade,entidade_id,usuario_id,motivo,valor_anterior,valor_novo
  ) values(v_pagamento.tenant_id,'recebimento',p_pagamento,v_usuario.id,trim(p_motivo),v_before,v_after);
  return jsonb_build_object('id',p_pagamento,'valor',p_valor,'aplicacoesAnteriores',v_aplicacoes,
    'aplicacoesNovas',v_novas_aplicacoes);
end
$$;

create function public.corrigir_pagamento_fornecedor(
  p_pagamento uuid,
  p_data date,
  p_tipo text,
  p_valor numeric,
  p_observacao text,
  p_motivo text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario public.usuario%rowtype;
  v_pagamento public.pagamento_fornecedor%rowtype;
  v_entrada public.entrada_mercadoria%rowtype;
  v_pago numeric(15,2);
  v_before jsonb;
  v_after jsonb;
begin
  select * into v_usuario from public.usuario
  where auth_user_id=auth.uid() and ativo and excluido_em is null;
  if auth.uid() is null or v_usuario.id is null
    or v_usuario.perfil not in ('GERENTE','DESENVOLVEDOR') then
    raise exception 'Acesso restrito a gerentes e desenvolvedores.';
  end if;
  if p_motivo is null or length(trim(p_motivo)) not between 3 and 2000 then
    raise exception 'Informe o motivo da correção.';
  end if;
  if p_valor is null or p_valor::text in ('NaN','Infinity','-Infinity')
    or p_valor <= 0 or p_valor <> round(p_valor,2) then
    raise exception 'Informe um valor positivo com até duas casas decimais.';
  end if;
  if p_tipo is null or p_tipo not in ('DINHEIRO','PIX','FRETE','TRANSFERENCIA','BOLETO','OUTRO') then
    raise exception 'Tipo de pagamento inválido.';
  end if;
  if p_data is null or p_data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data do pagamento não pode ser futura.';
  end if;
  if length(coalesce(p_observacao,'')) > 500 then raise exception 'Observação muito longa.'; end if;

  select * into v_pagamento from public.pagamento_fornecedor where id=p_pagamento for update;
  if v_pagamento.id is null or not public.tem_acesso_tenant(v_pagamento.tenant_id) then
    raise exception 'Pagamento não encontrado ou sem acesso.';
  end if;
  if v_pagamento.estornado_em is not null then
    raise exception 'Estorne o lançamento antes de corrigir um pagamento já estornado.';
  end if;
  select * into v_entrada from public.entrada_mercadoria where id=v_pagamento.entrada_id for update;
  if v_entrada.id is null or v_entrada.status<>'FINALIZADA' then
    raise exception 'A entrada relacionada não está disponível.';
  end if;
  if p_data < (v_entrada.data at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data do pagamento não pode ser anterior à entrada.';
  end if;
  select coalesce(sum(valor),0) into v_pago from public.pagamento_fornecedor
  where entrada_id=v_entrada.id and estornado_em is null and id<>p_pagamento;
  if p_valor > v_entrada.valor_total-v_pago then
    raise exception 'O novo valor excede o saldo da entrada. Corrija primeiro o pagamento ou a entrada relacionada.';
  end if;

  v_before := to_jsonb(v_pagamento);
  update public.pagamento_fornecedor set data=p_data,tipo=p_tipo,valor=p_valor,
    observacao=nullif(trim(p_observacao),'')
  where id=p_pagamento;
  select to_jsonb(p) into v_after from public.pagamento_fornecedor p where p.id=p_pagamento;
  insert into public.movimentacao_correcao(
    tenant_id,entidade,entidade_id,usuario_id,motivo,valor_anterior,valor_novo
  ) values(v_pagamento.tenant_id,'pagamento-fornecedor',p_pagamento,v_usuario.id,trim(p_motivo),v_before,v_after);
  return jsonb_build_object('id',p_pagamento,'saldoEntrada',v_entrada.valor_total-v_pago-p_valor);
end
$$;

revoke all on function public.corrigir_pagamento_cliente(uuid,numeric,text,timestamptz,text,text,text),
  public.corrigir_pagamento_fornecedor(uuid,date,text,numeric,text,text) from public,anon;
grant execute on function public.corrigir_pagamento_cliente(uuid,numeric,text,timestamptz,text,text,text),
  public.corrigir_pagamento_fornecedor(uuid,date,text,numeric,text,text) to authenticated;
