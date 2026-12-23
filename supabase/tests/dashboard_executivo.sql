-- Executar após as migrações em banco de teste com acesso administrativo.
do $teste$
declare
  ta uuid:=gen_random_uuid(); tb uuid:=gen_random_uuid();
  am uuid:=gen_random_uuid(); av uuid:=gen_random_uuid();
  um uuid:=gen_random_uuid(); uv uuid:=gen_random_uuid();
  ca uuid:=gen_random_uuid(); cb uuid:=gen_random_uuid();
  va uuid:=gen_random_uuid(); vc uuid:=gen_random_uuid(); vb uuid:=gen_random_uuid();
  hoje date:=(now() at time zone 'America/Sao_Paulo')::date;
  dados jsonb; rejeitado boolean; total_inicial bigint; ativos_iniciais bigint;
begin
  begin
    insert into public.tenant(id,nome) values(ta,'Dashboard A'),(tb,'Dashboard B');
    insert into auth.users(id,aud,role,email) values
      (am,'authenticated','authenticated',am::text||'@validation.invalid'),
      (av,'authenticated','authenticated',av::text||'@validation.invalid');
    insert into public.usuario(id,auth_user_id,tenant_id,nome,email,perfil) values
      (um,am,ta,'Gerente',am::text||'@validation.invalid','GERENTE'),
      (uv,av,ta,'Vendedor',av::text||'@validation.invalid','VENDEDOR');
    insert into public.cliente(id,tenant_id,nome) values(ca,ta,'Cliente A'),(cb,tb,'Cliente B');
    insert into public.venda(id,tenant_id,cliente_id,vendedor_id,numero,data_venda,tipo_venda,prazo_dias,data_vencimento,valor_total,valor_pago,saldo,status) values
      (va,ta,ca,um,1,now(),'PRAZO',5,hoje-1,100,40,60,'VENCIDA'),
      (vc,ta,ca,um,2,now(),'PRAZO',5,hoje+5,200,0,200,'CANCELADA'),
      (vb,tb,cb,um,1,now(),'PRAZO',5,hoje+5,900,0,900,'EM_ABERTO');
    insert into public.romaneio(venda_id,numero) values(va,1),(vc,2),(vb,1);
    insert into public.pagamento(tenant_id,cliente_id,usuario_id,valor,forma_pagamento,data,status)
      values(ta,ca,um,40,'PIX',now(),'REGISTRADO'),(tb,cb,um,900,'PIX',now(),'REGISTRADO');
    perform set_config('request.jwt.claim.sub',am::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',am,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    dados:=public.dashboard_executivo(ta,hoje,hoje,hoje-1);
    if (dados->>'faturamento')::numeric<>100 or (dados->>'quantidadeVendas')::int<>1
      or (dados->>'saldoReceber')::numeric<>60 or (dados->>'recebiveisVencidos')::numeric<>60
      or (dados->>'recebidoPeriodo')::numeric<>40
      or (dados->'formasPagamento'->0->>'total')::numeric<>40
      then raise exception 'Totais do dashboard divergentes: %',dados; end if;
    execute 'reset role';
    select count(*),count(*) filter(where ativo) into total_inicial,ativos_iniciais
      from public.cliente where tenant_id=ta;
    insert into public.devolucao(tenant_id,venda_id,usuario_id,valor_total,estorno_externo)
      values(ta,va,um,10,false);
    insert into public.cliente(tenant_id,nome)
      select ta,'Cliente de teste '||n from generate_series(1,1001) n;
    update public.cliente set ativo=false where id=ca;
    execute 'set local role authenticated';
    dados:=public.dashboard_executivo(ta,hoje,hoje,hoje-1);
    if (dados->>'faturamento')::numeric<>90 or (dados->>'clientesCadastrados')::bigint<>total_inicial+1001 or (dados->>'clientesAtivos')::bigint<>ativos_iniciais+1000
      then raise exception 'Devolução ou agregação acima do limite divergente: %',dados; end if;
    rejeitado:=false;
    begin perform public.dashboard_executivo(tb,hoje,hoje,hoje-1);
    exception when raise_exception then rejeitado:=sqlerrm='Acesso restrito.'; end;
    if not rejeitado then raise exception 'Loja externa acessível'; end if;
    rejeitado:=false;
    begin perform public.dashboard_executivo(null,hoje,hoje,hoje-1);
    exception when raise_exception then rejeitado:=sqlerrm='Acesso restrito.'; end;
    if not rejeitado then raise exception 'Gerente acessou todas as lojas'; end if;
    perform set_config('request.jwt.claim.sub',av::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',av,'role','authenticated')::text,true);
    rejeitado:=false;
    begin perform public.dashboard_executivo(ta,hoje,hoje,hoje-1);
    exception when raise_exception then rejeitado:=sqlerrm='Acesso restrito.'; end;
    if not rejeitado then raise exception 'Vendedor acessou dashboard'; end if;
    execute 'reset role';
    raise exception using errcode='ZX001',message='Teste concluído';
  exception when sqlstate 'ZX001' then null;
  end;
end $teste$;
