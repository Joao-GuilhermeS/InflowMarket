create or replace function public.dashboard_executivo(p_tenant uuid, p_inicio date, p_fim date, p_anterior date)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare resultado jsonb;
begin
  if not public.is_gerente_ou_desenvolvedor() or
     (p_tenant is null and not public.is_desenvolvedor()) or
     (p_tenant is not null and not public.tem_acesso_tenant(p_tenant)) then
    raise exception 'Acesso restrito.';
  end if;
  if p_inicio is null or p_fim is null or p_anterior is null or p_anterior >= p_inicio or p_fim < p_inicio then
    raise exception 'Intervalo inválido.';
  end if;
  with vendas as (
    select v.*, greatest(0, v.valor_total - coalesce((select sum(d.valor_total) from public.devolucao d
      where d.venda_id=v.id and d.status='REGISTRADA'),0)) as liquido,
      (v.data_venda at time zone 'America/Sao_Paulo')::date as dia
    from public.venda v where (p_tenant is null or v.tenant_id=p_tenant)
      and v.status <> 'CANCELADA'
      and v.data_venda >= (p_anterior::timestamp at time zone 'America/Sao_Paulo')
      and v.data_venda < ((p_fim+1)::timestamp at time zone 'America/Sao_Paulo')
      and exists(select 1 from public.romaneio r where r.venda_id=v.id)
  ), atuais as (select * from vendas where dia>=p_inicio),
  pagamentos as (
    select p.*, (p.data at time zone 'America/Sao_Paulo')::date as dia
    from public.pagamento p where (p_tenant is null or p.tenant_id=p_tenant)
      and p.status='REGISTRADO' and p.data >= (p_inicio::timestamp at time zone 'America/Sao_Paulo')
      and p.data < ((p_fim+1)::timestamp at time zone 'America/Sao_Paulo')
  ), entradas as (
    select e.* from public.entrada_mercadoria e where (p_tenant is null or e.tenant_id=p_tenant) and e.status='FINALIZADA'
  ), abertas as (
    select v.* from public.venda v where (p_tenant is null or v.tenant_id=p_tenant)
      and v.status <> 'CANCELADA' and v.saldo>0
      and exists(select 1 from public.romaneio r where r.venda_id=v.id)
  ), estoque as (
    select count(*) as ativos, count(*) filter(where quantidade_estoque<=0) as zerados
    from public.produto where ativo and (p_tenant is null or tenant_id=p_tenant)
  ), fornecedores as (
    select coalesce(sum(saldo),0) as saldo from public.contas_fornecedores where p_tenant is null or tenant_id=p_tenant
  ), grupos as (
    select case when p_fim-p_inicio<31 then dia
      when p_fim-p_inicio<90 then p_inicio + ((dia-p_inicio)/7)*7
      when p_fim-p_inicio<=730 then date_trunc('month',dia)::date
      else date_trunc('quarter',dia)::date end as chave, sum(liquido) as total
    from atuais group by 1
  ), recentes as (
    select v.*, greatest(0,v.valor_total-coalesce((select sum(d.valor_total) from public.devolucao d
      where d.venda_id=v.id and d.status='REGISTRADA'),0)) as liquido
    from public.venda v where (p_tenant is null or v.tenant_id=p_tenant) and v.status <> 'CANCELADA'
      and exists(select 1 from public.romaneio r where r.venda_id=v.id)
    order by v.data_venda desc,v.id limit 5
  ), recebimentos_recentes as (
    select * from public.pagamento where (p_tenant is null or tenant_id=p_tenant) and status='REGISTRADO'
    order by data desc,id limit 5
  ), atividades as (
    select 'venda' as tipo, v.id, v.data_venda as data, coalesce(c.nome,'Cliente') as nome, v.liquido as valor
    from recentes v left join public.cliente c on c.id=v.cliente_id
    union all
    select 'entrada',e.id,e.data,coalesce(f.nome,'Fornecedor'),e.valor_total
    from entradas e left join public.fornecedor f on f.id=e.fornecedor_id
    union all
    select 'recebimento',p.id,p.data,coalesce(c.nome,'Cliente'),p.valor from recebimentos_recentes p
      left join public.cliente c on c.id=p.cliente_id
    union all
    select 'pagamento',p.id,p.data::timestamp at time zone 'America/Sao_Paulo',coalesce(f.nome,'Fornecedor'),p.valor
    from public.pagamento_fornecedor p join entradas e on e.id=p.entrada_id
      left join public.fornecedor f on f.id=e.fornecedor_id
    where p.estornado_em is null
  )
  select jsonb_build_object(
    'faturamento',coalesce((select sum(liquido) from atuais),0),
    'faturamentoAnterior',coalesce((select sum(liquido) from vendas where dia<p_inicio),0),
    'quantidadeVendas',(select count(*) from atuais),
    'quantidadeVendasAnterior',(select count(*) from vendas where dia<p_inicio),
    'recebidoPeriodo',coalesce((select sum(valor) from pagamentos),0),
    'saldoReceber',coalesce((select sum(saldo) from abertas),0),
    'recebiveisVencidos',coalesce((select sum(saldo) from abertas where data_vencimento < (now() at time zone 'America/Sao_Paulo')::date),0),
    'venceHoje',coalesce((select sum(saldo) from abertas where data_vencimento=(now() at time zone 'America/Sao_Paulo')::date),0),
    'proximos7',coalesce((select sum(saldo) from abertas where data_vencimento > (now() at time zone 'America/Sao_Paulo')::date and data_vencimento <= (now() at time zone 'America/Sao_Paulo')::date+7),0),
    'devedores',(select count(distinct cliente_id) from abertas),
    'contasFornecedores',(select saldo from fornecedores),
    'comprasPeriodo',coalesce((select sum(valor_total) from entradas where (data at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim),0),
    'clientesCadastrados',(select count(*) from public.cliente where p_tenant is null or tenant_id=p_tenant),
    'clientesAtivos',(select count(*) from public.cliente where ativo and (p_tenant is null or tenant_id=p_tenant)),
    'estoque',(select to_jsonb(estoque) from estoque),
    'serieVendas',coalesce((select jsonb_agg(jsonb_build_object('dia',chave,'total',total) order by chave) from grupos),'[]'::jsonb),
    'formasPagamento',coalesce((select jsonb_agg(to_jsonb(x)) from
      (select forma_pagamento::text as forma,sum(valor) as total from pagamentos group by forma_pagamento) x),'[]'::jsonb),
    'movimentacoes',coalesce((select jsonb_agg(to_jsonb(x) order by data desc,id) from
      (select * from atividades order by data desc,id limit 5) x),'[]'::jsonb),
    'atualizadoEm',now()
  ) into resultado;
  return resultado;
end $$;
revoke all on function public.dashboard_executivo(uuid,date,date,date) from public,anon;
grant execute on function public.dashboard_executivo(uuid,date,date,date) to authenticated;
