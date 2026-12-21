-- Executar como administrador em banco de homologação após as migrações.
-- As fixtures são revertidas ao final.
do $teste$
declare
  loja uuid:=gen_random_uuid(); auth_id uuid:=gen_random_uuid(); operador uuid:=gen_random_uuid();
  cliente uuid:=gen_random_uuid(); v_produto uuid:=gen_random_uuid(); chave uuid:=gen_random_uuid();
  terminal uuid:=gen_random_uuid(); momento timestamptz:=now()-interval '1 day';
  itens jsonb; v_venda_id uuid; repetida uuid; bloqueado boolean;
begin
  begin
    insert into public.tenant(id,nome) values(loja,'Loja offline');
    insert into auth.users(id,aud,role,email)
      values(auth_id,'authenticated','authenticated',auth_id::text || '@validation.invalid');
    insert into public.usuario(id,auth_user_id,tenant_id,nome,email,perfil)
      values(operador,auth_id,loja,'Operador',auth_id::text || '@validation.invalid','VENDEDOR');
    insert into public.cliente(id,tenant_id,nome) values(cliente,loja,'Cliente');
    insert into public.produto(id,tenant_id,nome,unidade,quantidade_estoque)
      values(v_produto,loja,'Tomate','KG',2);
    itens:=jsonb_build_array(jsonb_build_object('produto_id',v_produto,'quantidade',5,'preco',4));
    perform set_config('request.jwt.claim.sub',auth_id::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_id,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    v_venda_id:=public.registrar_venda_offline(loja,cliente,operador,'PRAZO',null,7,itens,chave,terminal,momento,operador);
    repetida:=public.registrar_venda_offline(loja,cliente,operador,'PRAZO',null,7,itens,chave,terminal,momento,operador);
    if v_venda_id<>repetida then raise exception 'Venda duplicada'; end if;
    bloqueado:=false;
    begin
      perform public.registrar_venda_offline(loja,cliente,operador,'PRAZO',null,7,itens,chave,gen_random_uuid(),momento,operador);
    exception when raise_exception then bloqueado:=sqlerrm like 'Origem já registrada%'; end;
    if not bloqueado then raise exception 'Origem alterada'; end if;
    bloqueado:=false;
    begin
      perform public.registrar_venda_offline(loja,cliente,operador,'PRAZO',null,7,itens,gen_random_uuid(),terminal,momento,gen_random_uuid());
    exception when raise_exception then bloqueado:=sqlerrm like 'Sessão inválida%'; end;
    if not bloqueado then raise exception 'Operador substituído'; end if;
    bloqueado:=false;
    begin
      perform public.registrar_venda_offline(loja,cliente,operador,'PRAZO',null,7,itens,gen_random_uuid(),terminal,now()-interval '31 days',operador);
    exception when raise_exception then bloqueado:=sqlerrm like 'Venda com mais de 30 dias%'; end;
    if not bloqueado then raise exception 'Data antiga aceita'; end if;
    execute 'reset role';
    if (select quantidade_estoque from public.produto where id=v_produto)<>-3 or
       (select count(*) from public.movimentacao_estoque m join public.item_venda i on i.id=m.item_venda_id where i.venda_id=v_venda_id)<>1 or
       (select data_venda from public.venda where id=v_venda_id)<>momento or
       (select data_vencimento from public.venda where id=v_venda_id)<>((momento at time zone 'America/Sao_Paulo')::date+7) or
       (select count(*) from inflow_private.venda_origem o where o.venda_id=v_venda_id)<>1 then
      raise exception 'Rastreio, estoque ou vencimento incorreto';
    end if;
    raise exception using errcode='ZX004',message='Teste aprovado';
  exception when sqlstate 'ZX004' then
    raise notice 'Vendas offline aprovadas';
  end;
end $teste$;
