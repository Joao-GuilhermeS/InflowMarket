-- Exercita correções e isolamento. As fixtures são revertidas ao final.
do $teste$
declare
  t uuid:=gen_random_uuid(); outra uuid:=gen_random_uuid();
  auth_a uuid:=gen_random_uuid(); auth_b uuid:=gen_random_uuid();
  u uuid:=gen_random_uuid(); ub uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  v uuid:=gen_random_uuid(); v_pagamento_id uuid; rejeitado boolean:=false;
  instante timestamptz:=now()-interval '1 hour';
  lista jsonb;
begin
  begin
    insert into public.tenant(id,nome) values(t,'Correção A'),(outra,'Correção B');
    insert into auth.users(id,aud,role,email) values
      (auth_a,'authenticated','authenticated',auth_a::text||'@validation.invalid'),
      (auth_b,'authenticated','authenticated',auth_b::text||'@validation.invalid');
    insert into public.usuario(id,auth_user_id,tenant_id,nome,email,perfil) values
      (u,auth_a,t,'Gerente A',auth_a::text||'@validation.invalid','GERENTE'),
      (ub,auth_b,outra,'Gerente B',auth_b::text||'@validation.invalid','GERENTE');
    insert into public.cliente(id,tenant_id,nome) values(c,t,'Cliente de teste');
    insert into public.venda(id,tenant_id,cliente_id,vendedor_id,numero,data_venda,tipo_venda,
      prazo_dias,data_vencimento,valor_total,valor_pago,saldo,status)
    values(v,t,c,u,1,now()-interval '2 days','PRAZO',10,current_date+8,100,0,100,'EM_ABERTO');
    perform set_config('request.jwt.claim.sub',auth_a::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_a,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    v_pagamento_id:=public.registrar_pagamento_financeiro(c,v,40,'DINHEIRO',instante,null,gen_random_uuid(),null);
    lista:=public.listar_movimentacoes(t,'recebimento','Cliente de teste',1,50);
    if not exists(select 1 from jsonb_array_elements(lista->'itens') i where i->>'id'=v_pagamento_id::text)
      then raise exception 'Recebimento ausente na listagem'; end if;
    perform public.corrigir_pagamento_cliente(v_pagamento_id,30,'DINHEIRO',instante,null,null,'Valor informado incorretamente');
    perform set_config('request.jwt.claim.sub',auth_b::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_b,'role','authenticated')::text,true);
    begin
      perform public.corrigir_pagamento_cliente(v_pagamento_id,20,'DINHEIRO',instante,null,null,'Tentativa externa');
    exception when raise_exception then rejeitado:=sqlerrm='Recebimento não encontrado ou sem acesso.'; end;
    if not rejeitado then raise exception 'Correção entre lojas não foi bloqueada'; end if;
    execute 'reset role';
    if not exists(select 1 from public.venda where id=v and valor_pago=30 and saldo=70)
      or not exists(select 1 from public.pagamento where id=v_pagamento_id and valor=30)
      or not exists(select 1 from public.movimentacao_correcao where entidade_id=v_pagamento_id
        and usuario_id=u and (valor_anterior->>'valor')::numeric=40 and (valor_novo->>'valor')::numeric=30) then
      raise exception 'Saldo ou auditoria da correção divergente';
    end if;
    raise exception using errcode='ZX005',message='Teste aprovado';
  exception when sqlstate 'ZX005' then raise notice 'Correções auditadas aprovadas'; end;
end $teste$;

-- Dados fictícios, revertidos ao concluir o bloco.
do $teste_fornecedor$
declare
  loja uuid := gen_random_uuid();
  auth_gerente uuid := gen_random_uuid();
  gerente uuid := gen_random_uuid();
  fornecedor uuid := gen_random_uuid();
  produto uuid := gen_random_uuid();
  entrada uuid := gen_random_uuid();
  pagamento uuid;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  lista jsonb;
begin
  begin
    insert into public.tenant(id,nome) values(loja,'Teste correção fornecedor');
    insert into auth.users(id,aud,role,email)
      values(auth_gerente,'authenticated','authenticated',auth_gerente::text||'@validation.invalid');
    insert into public.usuario(id,auth_user_id,tenant_id,nome,email,perfil)
      values(gerente,auth_gerente,loja,'Gerente teste',auth_gerente::text||'@validation.invalid','GERENTE');
    insert into public.fornecedor(id,tenant_id,nome) values(fornecedor,loja,'Fornecedor teste');
    insert into public.produto(id,tenant_id,nome,unidade) values(produto,loja,'Produto teste','kg');
    insert into public.entrada_mercadoria(id,tenant_id,fornecedor_id,usuario_id,data)
      values(entrada,loja,fornecedor,gerente,now()-interval '2 days');
    insert into public.item_entrada(entrada_id,produto_id,quantidade,custo_unitario,valor_total)
      values(entrada,produto,10,10,100);
    perform set_config('request.jwt.claim.sub',auth_gerente::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_gerente,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    perform public.finalizar_entrada_mercadoria(entrada);
    pagamento := public.registrar_pagamento_fornecedor(entrada,hoje,'DINHEIRO',40,gen_random_uuid());
    lista := public.listar_movimentacoes(loja,'pagamento-fornecedor','Fornecedor teste',1,50);
    if not exists(select 1 from jsonb_array_elements(lista->'itens') i where i->>'id'=pagamento::text)
      then raise exception 'Pagamento ao fornecedor ausente na listagem'; end if;
    perform public.corrigir_pagamento_fornecedor(pagamento,hoje,'DINHEIRO',30,'Teste','Valor digitado incorretamente');
    execute 'reset role';
    if not exists(select 1 from public.pagamento_fornecedor where id=pagamento and valor=30)
      or not exists(select 1 from public.contas_fornecedores where entrada_id=entrada and valor_pago=30 and saldo=70)
      or not exists(select 1 from public.movimentacao_correcao where entidade_id=pagamento
        and entidade='pagamento-fornecedor' and usuario_id=gerente
        and (valor_anterior->>'valor')::numeric=40 and (valor_novo->>'valor')::numeric=30)
      then raise exception 'Correção de fornecedor ou auditoria divergente'; end if;
    raise exception using errcode='ZX006',message='Teste aprovado';
  exception when sqlstate 'ZX006' then raise notice 'Correção de fornecedor aprovada'; end;
end $teste_fornecedor$;
