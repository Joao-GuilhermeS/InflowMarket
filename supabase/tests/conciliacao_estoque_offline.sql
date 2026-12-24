-- Executar após as migrações em homologação. Todas as fixtures são revertidas.
do $teste$
<<caso>>
declare
  loja uuid:=gen_random_uuid(); outra_loja uuid:=gen_random_uuid();
  auth_gerente uuid:=gen_random_uuid(); auth_vendedor uuid:=gen_random_uuid();
  gerente uuid:=gen_random_uuid(); vendedor uuid:=gen_random_uuid();
  cliente uuid:=gen_random_uuid(); produto uuid:=gen_random_uuid();
  chave uuid:=gen_random_uuid(); terminal uuid:=gen_random_uuid();
  momento timestamptz:=now()-interval '1 hour';
  itens jsonb; venda uuid; repetida uuid; bloqueado boolean;
begin
  begin
    insert into public.tenant(id,nome,politica_estoque)
      values(loja,'Loja teste conciliação','BLOQUEAR'),(outra_loja,'Outra loja','BLOQUEAR');
    insert into auth.users(id,aud,role,email) values
      (auth_gerente,'authenticated','authenticated',auth_gerente::text||'@validation.invalid'),
      (auth_vendedor,'authenticated','authenticated',auth_vendedor::text||'@validation.invalid');
    insert into public.usuario(id,auth_user_id,tenant_id,nome,email,perfil) values
      (gerente,auth_gerente,loja,'Gerente',auth_gerente::text||'@validation.invalid','GERENTE'),
      (vendedor,auth_vendedor,loja,'Vendedor',auth_vendedor::text||'@validation.invalid','VENDEDOR');
    insert into public.cliente(id,tenant_id,nome) values(cliente,loja,'Cliente teste');
    insert into public.produto(id,tenant_id,nome,unidade,quantidade_estoque)
      values(produto,loja,'Batata teste','KG',2);
    itens:=jsonb_build_array(jsonb_build_object('produto_id',produto,'quantidade',5,'preco',4));
    perform set_config('request.jwt.claim.sub',auth_vendedor::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_vendedor,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    bloqueado:=false;
    begin
      perform public.conciliar_venda_offline(loja,cliente,vendedor,'AVISTA','DINHEIRO',null,itens,
        chave,terminal,momento,vendedor,'Entrega confirmada pelo gerente',true);
    exception when raise_exception then bloqueado:=sqlerrm like 'Conciliação exige%'; end;
    if not bloqueado then raise exception 'Vendedor autorizado indevidamente'; end if;
    perform set_config('request.jwt.claim.sub',auth_gerente::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_gerente,'role','authenticated')::text,true);
    bloqueado:=false;
    begin
      perform public.registrar_venda_offline(loja,cliente,gerente,'AVISTA','DINHEIRO',null,itens,
        chave,terminal,momento,gerente);
    exception when raise_exception then bloqueado:=sqlerrm like 'Estoque insuficiente%'; end;
    if not bloqueado then raise exception 'Bloqueio normal ausente'; end if;
    bloqueado:=false;
    begin
      perform public.conciliar_venda_offline(loja,cliente,gerente,'AVISTA','DINHEIRO',null,itens,
        chave,terminal,momento,gerente,'Motivo de teste válido',false);
    exception when raise_exception then bloqueado:=sqlerrm like 'Confirme a entrega%'; end;
    if not bloqueado then raise exception 'Confirmação dispensada'; end if;
    bloqueado:=false;
    begin
      perform public.conciliar_venda_offline(outra_loja,cliente,gerente,'AVISTA','DINHEIRO',null,itens,
        chave,terminal,momento,gerente,'Motivo de teste válido',true);
    exception when raise_exception then bloqueado:=sqlerrm like 'Conciliação exige%'; end;
    if not bloqueado then raise exception 'Acesso entre lojas'; end if;
    venda:=public.conciliar_venda_offline(loja,cliente,gerente,'AVISTA','DINHEIRO',null,itens,
      chave,terminal,momento,gerente,'Entrega confirmada pelo gerente',true);
    repetida:=public.conciliar_venda_offline(loja,cliente,gerente,'AVISTA','DINHEIRO',null,itens,
      chave,terminal,momento,gerente,'Entrega confirmada pelo gerente',true);
    if venda<>repetida then raise exception 'Venda duplicada'; end if;
    bloqueado:=false;
    begin
      perform public.conciliar_venda_offline(loja,cliente,gerente,'AVISTA','DINHEIRO',null,
        jsonb_build_array(jsonb_build_object('produto_id',produto,'quantidade',6,'preco',4)),
        chave,terminal,momento,gerente,'Entrega confirmada pelo gerente',true);
    exception when raise_exception then bloqueado:=sqlerrm like 'Tentativa já registrada%'; end;
    if not bloqueado then raise exception 'Dados alterados aceitos'; end if;
    execute 'reset role';
    if (select quantidade_estoque from public.produto where id=caso.produto)<>-3
       or (select politica_estoque from public.tenant where id=loja)<>'BLOQUEAR'
       or (select count(*) from inflow_private.venda_conciliacao_estoque c
           where c.tenant_id=loja and c.chave=caso.chave and c.venda_id=caso.venda)<>1
       or (select count(*) from public.historico where entidade_id=caso.venda
           and descricao like 'Conciliação de estoque%')<>1 then
      raise exception 'Saldo, política ou auditoria incorretos';
    end if;
    raise exception using errcode='ZX005',message='Teste aprovado';
  exception when sqlstate 'ZX005' then
    raise notice 'Conciliação de estoque aprovada';
  end;
end $teste$;
