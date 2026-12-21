-- Executar com conexão administrativa após as migrações. Os dados são revertidos.
do $teste$
declare
  loja uuid := gen_random_uuid(); outra uuid := gen_random_uuid();
  auth_gerente uuid := gen_random_uuid(); auth_vendedor uuid := gen_random_uuid();
  gerente uuid := gen_random_uuid(); vendedor uuid := gen_random_uuid();
  fornecedor uuid := gen_random_uuid(); externo uuid := gen_random_uuid();
  produto uuid := gen_random_uuid(); entrada uuid := gen_random_uuid(); alheia uuid := gen_random_uuid();
  chave uuid := gen_random_uuid(); pagamento uuid; repetido uuid;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  rejeitado boolean;
begin
  begin
    insert into public.tenant(id,nome) values(loja,'Teste fornecedores'),(outra,'Outra loja');
    insert into auth.users(id,aud,role,email) values
      (auth_gerente,'authenticated','authenticated',auth_gerente::text || '@validation.invalid'),
      (auth_vendedor,'authenticated','authenticated',auth_vendedor::text || '@validation.invalid');
    insert into public.usuario(id,auth_user_id,tenant_id,nome,email,perfil) values
      (gerente,auth_gerente,loja,'Gerente','gerente@validation.invalid','GERENTE'),
      (vendedor,auth_vendedor,loja,'Vendedor','vendedor@validation.invalid','VENDEDOR');
    insert into public.fornecedor(id,tenant_id,nome) values
      (fornecedor,loja,'Batata'),(externo,outra,'Fornecedor externo');
    insert into public.produto(id,tenant_id,nome,unidade) values(produto,loja,'Batata especial','kg');
    insert into public.entrada_mercadoria(id,tenant_id,fornecedor_id,usuario_id,data) values
      (entrada,loja,fornecedor,gerente,now()-interval '5 days'),
      (alheia,outra,externo,gerente,now()-interval '5 days');
    insert into public.item_entrada(entrada_id,produto_id,quantidade,custo_unitario,valor_total)
      values(entrada,produto,800,115,92000);
    update public.entrada_mercadoria set status='FINALIZADA', valor_total=50 where id=alheia;
    perform set_config('request.jwt.claim.sub',auth_gerente::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_gerente,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    perform public.finalizar_entrada_mercadoria(entrada);
    if not exists(select 1 from public.contas_fornecedores where entrada_id=entrada and valor_total=92000 and saldo=92000)
      then raise exception 'Falha ao contabilizar entrada'; end if;
    if exists(select 1 from public.contas_fornecedores where entrada_id=alheia)
      then raise exception 'Conta de outra loja visível'; end if;
    rejeitado := false;
    begin
      insert into public.pagamento_fornecedor(tenant_id,entrada_id,usuario_id,chave_registro,data,tipo,valor)
        values(loja,entrada,gerente,gen_random_uuid(),hoje,'PIX',1);
    exception when insufficient_privilege then rejeitado := true; end;
    if not rejeitado then raise exception 'Gravação direta de pagamento permitida'; end if;
    pagamento := public.registrar_pagamento_fornecedor(entrada,hoje,'FRETE',8800,chave,null);
    repetido := public.registrar_pagamento_fornecedor(entrada,hoje,'FRETE',8800,chave,null);
    if repetido <> pagamento then raise exception 'Pagamento duplicado'; end if;
    perform public.registrar_pagamento_fornecedor(entrada,hoje,'DINHEIRO',1200,gen_random_uuid());
    perform public.registrar_pagamento_fornecedor(entrada,hoje,'DINHEIRO',6900,gen_random_uuid());
    perform public.registrar_pagamento_fornecedor(entrada,hoje,'PIX',6600,gen_random_uuid());
    perform public.registrar_pagamento_fornecedor(entrada,hoje,'PIX',8000,gen_random_uuid());
    perform public.registrar_pagamento_fornecedor(entrada,hoje,'DINHEIRO',10000,gen_random_uuid());
    perform public.registrar_pagamento_fornecedor(entrada,hoje,'PIX',13600,gen_random_uuid());
    if not exists(select 1 from public.contas_fornecedores where entrada_id=entrada and valor_pago=55100 and saldo=36900)
      then raise exception 'Saldo da planilha divergente'; end if;
    if (public.consultar_contas_fornecedores(fornecedor,'Batata','ABERTO',99,10)->'totais'->>'saldo')::numeric <> 36900
      or (public.consultar_contas_fornecedores(fornecedor,'Batata','ABERTO',99,10)->>'pagina')::integer <> 1
      or jsonb_array_length(public.consultar_contas_fornecedores(fornecedor,'inexistente','TODOS',1,10)->'contas') <> 0
      then raise exception 'Consulta paginada divergente'; end if;
    rejeitado := false;
    begin
      perform public.registrar_pagamento_fornecedor(entrada,hoje,'PIX',36901,gen_random_uuid());
    exception when raise_exception then rejeitado := sqlerrm like 'Valor superior%'; end;
    if not rejeitado then raise exception 'Excesso aceito'; end if;
    rejeitado := false;
    begin
      perform public.registrar_pagamento_fornecedor(entrada,hoje,'PIX',1,chave);
    exception when raise_exception then rejeitado := sqlerrm like 'Chave de registro%'; end;
    if not rejeitado then raise exception 'Chave alterada aceita'; end if;
    rejeitado := false;
    begin
      perform public.registrar_pagamento_fornecedor(alheia,hoje,'PIX',1,gen_random_uuid());
    exception when raise_exception then rejeitado := sqlerrm like 'Entrada indisponível%'; end;
    if not rejeitado then raise exception 'Acesso externo aceito'; end if;
    perform public.estornar_pagamento_fornecedor(pagamento,'Correção do frete');
    perform public.estornar_pagamento_fornecedor(pagamento,'Correção do frete');
    if not exists(select 1 from public.contas_fornecedores where entrada_id=entrada and valor_pago=46300 and saldo=45700)
      then raise exception 'Estorno divergente'; end if;
    perform set_config('request.jwt.claim.sub',auth_vendedor::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_vendedor,'role','authenticated')::text,true);
    if exists(select 1 from public.contas_fornecedores where entrada_id=entrada)
      then raise exception 'Vendedor consultou conta'; end if;
    rejeitado := false;
    begin
      perform public.registrar_pagamento_fornecedor(entrada,hoje,'PIX',1,gen_random_uuid());
    exception when raise_exception then rejeitado := sqlerrm like 'Acesso restrito%'; end;
    if not rejeitado then raise exception 'Vendedor registrou pagamento'; end if;
    execute 'reset role';
    raise exception using errcode='ZX001',message='Teste concluído';
  exception when sqlstate 'ZX001' then null;
  end;
end $teste$;
