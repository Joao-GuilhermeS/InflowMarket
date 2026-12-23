-- Executar após as migrações em banco de teste com acesso administrativo.
do $teste$
declare
  t uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); a uuid:=gen_random_uuid();
  c uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); v uuid:=gen_random_uuid();
  e uuid:=gen_random_uuid(); hoje date:=(now() at time zone 'America/Sao_Paulo')::date;
  dados jsonb; rejeitado boolean;
begin
  begin
    insert into public.tenant(id,nome,pix_key) values(t,'Financeiro dashboard','pix-teste@loja.test');
    insert into auth.users(id,aud,role,email) values(a,'authenticated','authenticated',a::text||'@validation.invalid');
    insert into public.usuario(id,auth_user_id,tenant_id,nome,email,perfil)
      values(u,a,t,'Gerente',a::text||'@validation.invalid','GERENTE');
    insert into public.cliente(id,tenant_id,nome) values(c,t,'Cliente teste');
    insert into public.fornecedor(id,tenant_id,nome) values(f,t,'Fornecedor teste');
    insert into public.venda(id,tenant_id,cliente_id,vendedor_id,numero,data_venda,tipo_venda,forma_pagamento,
      valor_total,valor_pago,saldo,status)
      values(v,t,c,u,1,now(),'AVISTA','DINHEIRO',120,120,0,'PAGA');
    insert into public.romaneio(venda_id,numero) values(v,1);
    insert into public.entrada_mercadoria(id,tenant_id,fornecedor_id,usuario_id,data,valor_total,status)
      values(e,t,f,u,now(),40,'FINALIZADA');
    insert into public.pagamento(tenant_id,cliente_id,usuario_id,valor,forma_pagamento,data,status,chave_registro)
      values(t,c,u,80,'PIX',now(),'REGISTRADO',gen_random_uuid());

    perform set_config('request.jwt.claim.sub',a::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    dados:=public.dashboard_financeiro_periodo(t,hoje,hoje);
    if (dados->'serieFinanceira'->0->>'vendas')::numeric<>120
      or (dados->'serieFinanceira'->0->>'entradas')::numeric<>40
      or (dados->'serieFinanceira'->0->>'lucro')::numeric<>80
      or (dados->'formasPagamento'->0->>'total')::numeric<>80
      or dados->'recebimentos'->0->>'pixDestino'<>'pix-teste@loja.test' then
      raise exception 'Série financeira, recebimentos ou destino Pix divergente: %',dados;
    end if;
    rejeitado:=false;
    begin perform public.dashboard_financeiro_periodo(null,hoje,hoje);
    exception when raise_exception then rejeitado:=sqlerrm='Acesso restrito.'; end;
    if not rejeitado then raise exception 'Gerente acessou todas as lojas'; end if;
    execute 'reset role';
    raise exception using errcode='ZX001',message='Teste concluído';
  exception when sqlstate 'ZX001' then null;
  end;
end $teste$;
