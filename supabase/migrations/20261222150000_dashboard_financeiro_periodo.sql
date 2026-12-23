alter type public.forma_pagamento add value if not exists 'CHEQUE';
alter table public.pagamento add column if not exists pix_destino text;

create or replace function public.registrar_pagamento_financeiro(
  p_cliente_id uuid, p_venda_id uuid, p_valor numeric, p_forma text,
  p_data timestamptz, p_observacao text, p_chave uuid, p_comprovante jsonb default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_cliente public.cliente%rowtype;
  v_venda public.venda%rowtype;
  v_usuario uuid;
  v_id uuid;
  v_restante numeric(15,2);
  v_aplicar numeric(15,2);
  v_saldo numeric(15,2);
  v_pagamento public.pagamento%rowtype;
  v_saldo_selecionado numeric(15,2);
  v_fifo boolean;
  v_aplicacoes jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or not public.is_gerente_ou_desenvolvedor() then
    raise exception 'Apenas gerentes e desenvolvedores podem registrar pagamentos.';
  end if;
  select * into v_cliente from public.cliente where id = p_cliente_id for update;
  if not found or not public.tem_acesso_tenant(v_cliente.tenant_id) then
    raise exception 'Cliente não encontrado ou acesso não autorizado.';
  end if;
  select id into v_usuario from public.usuario where auth_user_id = auth.uid() and ativo;
  if v_usuario is null then raise exception 'Usuário inativo.'; end if;
  if p_chave is null then raise exception 'Identificador obrigatório.'; end if;
  select * into v_pagamento from public.pagamento where chave_registro = p_chave and cliente_id = p_cliente_id;
  if found then
    if v_pagamento.valor is distinct from p_valor or v_pagamento.data is distinct from p_data
      or v_pagamento.forma_pagamento::text is distinct from p_forma
      or v_pagamento.observacao is distinct from nullif(trim(p_observacao),'')
      or v_pagamento.comprovante is distinct from p_comprovante
      or v_pagamento.venda_referencia_id is distinct from p_venda_id then
      raise exception 'Esta tentativa já foi registrada com outros dados. Atualize o extrato antes de continuar.';
    end if;
    return v_pagamento.id;
  end if;
  if p_valor is null or p_valor::text in ('NaN', 'Infinity', '-Infinity') or p_valor <= 0 or p_valor <> round(p_valor, 2) then
    raise exception 'Informe um valor positivo com até duas casas decimais.';
  end if;
  if p_data is null or p_data > now() + interval '1 minute' then raise exception 'Data de pagamento inválida ou futura.'; end if;
  if p_forma is null or p_forma not in ('PIX','DINHEIRO','CARTAO','TRANSFERENCIA','CHEQUE') then raise exception 'Forma de pagamento inválida.'; end if;
  if p_comprovante is not null and (
    jsonb_typeof(p_comprovante) <> 'object' or
    coalesce(p_comprovante->>'tipo', '') not in ('application/pdf','image/png','image/jpeg') or
    coalesce(length(p_comprovante->>'nome'), 0) = 0 or
    coalesce(length(p_comprovante->>'base64'), 0) = 0 or
    octet_length(p_comprovante::text) > 2900000
  ) then raise exception 'Comprovante inválido. Utilize PDF, PNG ou JPG de até 2 MB.'; end if;
  perform id from public.venda where cliente_id = p_cliente_id and tenant_id = v_cliente.tenant_id
    and status in ('EM_ABERTO','VENCIDA') and saldo > 0 order by data_venda, id for update;
  select coalesce(sum(saldo),0) into v_saldo from public.venda
    where cliente_id = p_cliente_id and tenant_id = v_cliente.tenant_id and saldo > 0
      and status in ('EM_ABERTO','VENCIDA');
  if p_venda_id is not null then
    select saldo into v_saldo_selecionado from public.venda
      where id = p_venda_id and cliente_id = p_cliente_id and tenant_id = v_cliente.tenant_id
        and saldo > 0 and status in ('EM_ABERTO','VENCIDA');
    if not found then raise exception 'Pedido não encontrado ou sem saldo em aberto.'; end if;
  end if;
  if p_valor > v_saldo then raise exception 'O pagamento excede o saldo disponível. Atualize o extrato.'; end if;
  v_fifo := p_venda_id is null or p_valor > v_saldo_selecionado;
  insert into public.pagamento(tenant_id, cliente_id, usuario_id, valor, forma_pagamento, data, observacao, chave_registro, comprovante, venda_referencia_id)
    values(v_cliente.tenant_id, p_cliente_id, v_usuario, p_valor, p_forma::public.forma_pagamento, p_data, nullif(trim(p_observacao),''), p_chave, p_comprovante, p_venda_id) returning id into v_id;
  v_restante := p_valor;
  for v_venda in select * from public.venda where cliente_id = p_cliente_id and tenant_id = v_cliente.tenant_id
    and saldo > 0 and status in ('EM_ABERTO','VENCIDA') and (v_fifo or id = p_venda_id) order by data_venda, id
  loop
    exit when v_restante = 0;
    if v_venda.data_venda > p_data then
      raise exception 'O pagamento não pode ser anterior às compras em aberto.';
    end if;
    v_aplicar := least(v_restante, v_venda.saldo);
    v_aplicacoes := v_aplicacoes || jsonb_build_array(jsonb_build_object(
      'venda_id', v_venda.id, 'numero', v_venda.numero, 'valor_aplicado', v_aplicar));
    insert into public.pagamento_aplicacao(pagamento_id,venda_id,valor_aplicado) values(v_id,v_venda.id,v_aplicar);
    update public.venda set valor_pago = valor_pago + v_aplicar, saldo = saldo - v_aplicar,
      status = case when saldo - v_aplicar = 0 then 'PAGA'::public.status_venda
        when data_vencimento < (now() at time zone 'America/Sao_Paulo')::date then 'VENCIDA'::public.status_venda else 'EM_ABERTO'::public.status_venda end,
      data_atualizacao = now() where id = v_venda.id;
    v_restante := v_restante - v_aplicar;
  end loop;
  if v_restante <> 0 then raise exception 'Saldo alterado. Recarregue e tente novamente.'; end if;
  update public.conta_cliente set saldo_devedor = (
    select coalesce(sum(saldo),0) from public.venda where cliente_id = p_cliente_id
      and tenant_id = v_cliente.tenant_id and status <> 'CANCELADA'
  ), data_atualizacao = now() where cliente_id = p_cliente_id;
  insert into public.historico(tenant_id,usuario_id,entidade,entidade_id,tipo_operacao,descricao,valor_novo)
    values(v_cliente.tenant_id,v_usuario,'pagamento',v_id,'REGISTRO','Pagamento registrado pelo módulo financeiro',
      jsonb_build_object('valor',p_valor,'cliente_id',p_cliente_id,'venda_id',p_venda_id,'forma',p_forma,'data',p_data,'criterio',case when v_fifo then 'FIFO' else 'DIRECIONADO' end,'aplicacoes',v_aplicacoes));
  return v_id;
end $$;
revoke all on function public.registrar_pagamento_financeiro(uuid,uuid,numeric,text,timestamptz,text,uuid,jsonb) from public, anon;
grant execute on function public.registrar_pagamento_financeiro(uuid,uuid,numeric,text,timestamptz,text,uuid,jsonb) to authenticated;

create or replace function public.registrar_pagamento_pix_destino()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.forma_pagamento::text = 'PIX' and new.pix_destino is null then
    select t.pix_key into new.pix_destino from public.tenant t where t.id = new.tenant_id;
  end if;
  return new;
end $$;
revoke all on function public.registrar_pagamento_pix_destino() from public, anon, authenticated;
create trigger pagamento_pix_destino_snapshot
before insert on public.pagamento
for each row execute function public.registrar_pagamento_pix_destino();

create function public.dashboard_financeiro_periodo(p_tenant uuid, p_inicio date, p_fim date)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare resultado jsonb;
begin
  if not public.is_gerente_ou_desenvolvedor() or
     (p_tenant is null and not public.is_desenvolvedor()) or
     (p_tenant is not null and not public.tem_acesso_tenant(p_tenant)) then
    raise exception 'Acesso restrito.';
  end if;
  if p_inicio is null or p_fim is null or p_inicio < date '1001-01-01' or p_fim < p_inicio then
    raise exception 'Intervalo inválido.';
  end if;

  with calendario as (
    select d::date as dia from pg_catalog.generate_series(p_inicio, p_fim, interval '1 day') d
  ), chaves as (
    select distinct case
      when p_fim-p_inicio < 31 then dia
      when p_fim-p_inicio < 90 then p_inicio + ((dia-p_inicio)/7)*7
      when p_fim-p_inicio <= 730 then pg_catalog.date_trunc('month',dia)::date
      else pg_catalog.date_trunc('quarter',dia)::date
    end as dia from calendario
  ), vendas as (
    select case
      when p_fim-p_inicio < 31 then (v.data_venda at time zone 'America/Sao_Paulo')::date
      when p_fim-p_inicio < 90 then p_inicio + (((v.data_venda at time zone 'America/Sao_Paulo')::date-p_inicio)/7)*7
      when p_fim-p_inicio <= 730 then pg_catalog.date_trunc('month',(v.data_venda at time zone 'America/Sao_Paulo')::date)::date
      else pg_catalog.date_trunc('quarter',(v.data_venda at time zone 'America/Sao_Paulo')::date)::date
    end as dia, sum(v.valor_total) as total
    from public.venda v
    where (p_tenant is null or v.tenant_id=p_tenant) and v.status <> 'CANCELADA'
      and (v.data_venda at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
      and exists(select 1 from public.romaneio r where r.venda_id=v.id)
    group by 1
  ), entradas as (
    select case
      when p_fim-p_inicio < 31 then (e.data at time zone 'America/Sao_Paulo')::date
      when p_fim-p_inicio < 90 then p_inicio + (((e.data at time zone 'America/Sao_Paulo')::date-p_inicio)/7)*7
      when p_fim-p_inicio <= 730 then pg_catalog.date_trunc('month',(e.data at time zone 'America/Sao_Paulo')::date)::date
      else pg_catalog.date_trunc('quarter',(e.data at time zone 'America/Sao_Paulo')::date)::date
    end as dia, sum(e.valor_total) as total
    from public.entrada_mercadoria e
    where (p_tenant is null or e.tenant_id=p_tenant) and e.status='FINALIZADA'
      and (e.data at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
    group by 1
  ), serie as (
    select c.dia, coalesce(v.total,0) as vendas, coalesce(e.total,0) as entradas
    from chaves c left join vendas v using(dia) left join entradas e using(dia)
  ), pagamentos as (
    select p.* from public.pagamento p
    where (p_tenant is null or p.tenant_id=p_tenant) and p.status='REGISTRADO'
      and (p.data at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
  )
  select jsonb_build_object(
    'serieFinanceira',coalesce((select jsonb_agg(jsonb_build_object(
      'dia',dia,'vendas',vendas,'entradas',entradas,'lucro',vendas-entradas
    ) order by dia) from serie),'[]'::jsonb),
    'formasPagamento',coalesce((select jsonb_agg(jsonb_build_object('forma',forma_pagamento::text,'total',total) order by forma_pagamento::text)
      from (select forma_pagamento,sum(valor) as total from pagamentos group by forma_pagamento) x),'[]'::jsonb),
    'recebidoPeriodo',coalesce((select sum(valor) from pagamentos),0),
    'recebimentos',coalesce((select jsonb_agg(jsonb_build_object(
      'id',p.id,'data',p.data,'valor',p.valor,'forma',p.forma_pagamento::text,
      'pixDestino',p.pix_destino,'observacao',p.observacao,'clienteId',p.cliente_id,
      'cliente',c.nome,'vendaReferenciaId',p.venda_referencia_id,
      'vendaReferencia',vr.numero,'aplicacoes',coalesce(a.itens,'[]'::jsonb)
    ) order by p.data desc,p.id) from pagamentos p
      join public.cliente c on c.id=p.cliente_id
      left join public.venda vr on vr.id=p.venda_referencia_id
      left join lateral (
        select jsonb_agg(jsonb_build_object('vendaId',v.id,'numero',v.numero,'valor',pa.valor_aplicado) order by v.numero) as itens
        from public.pagamento_aplicacao pa join public.venda v on v.id=pa.venda_id
        where pa.pagamento_id=p.id
      ) a on true),'[]'::jsonb)
  ) into resultado;
  return resultado;
end $$;
revoke all on function public.dashboard_financeiro_periodo(uuid,date,date) from public,anon;
grant execute on function public.dashboard_financeiro_periodo(uuid,date,date) to authenticated;
