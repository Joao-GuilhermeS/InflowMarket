-- Executar em conexão administrativa de teste. Todas as fixtures são revertidas.
do $teste$
declare
  ta uuid:=gen_random_uuid(); tb uuid:=gen_random_uuid();
  auth_a uuid:=gen_random_uuid(); auth_b uuid:=gen_random_uuid();
  ua uuid:=gen_random_uuid(); ub uuid:=gen_random_uuid();
  ca uuid:=gen_random_uuid(); cb uuid:=gen_random_uuid();
  pa uuid:=gen_random_uuid(); pb uuid:=gen_random_uuid();
  chave uuid:=gen_random_uuid(); v_venda_id uuid; repetida uuid;
  itens jsonb; bloqueado boolean;
begin
  begin
    insert into public.tenant(id,nome) values(ta,'Teste A'),(tb,'Teste B');
    insert into auth.users(id,aud,role,email) values
      (auth_a,'authenticated','authenticated',auth_a::text || '@validation.invalid'),
      (auth_b,'authenticated','authenticated',auth_b::text || '@validation.invalid');
    insert into public.usuario(id,auth_user_id,tenant_id,nome,email,perfil) values
      (ua,auth_a,ta,'Vendedor A',auth_a::text || '@validation.invalid','VENDEDOR'),
      (ub,auth_b,tb,'Vendedor B',auth_b::text || '@validation.invalid','GERENTE');
    insert into public.cliente(id,tenant_id,nome) values(ca,ta,'Cliente A'),(cb,tb,'Cliente B');
    insert into public.produto(id,tenant_id,nome,unidade,quantidade_estoque)
      values(pa,ta,'Produto A','KG',10),(pb,tb,'Produto B','KG',10);
    perform set_config('request.jwt.claim.sub',auth_a::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_a,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    itens:=jsonb_build_array(jsonb_build_object('produto_id',pa,'quantidade',2,'preco',5));
    v_venda_id:=public.registrar_venda(ta,ca,ua,'PRAZO',null,7,itens,chave);
    repetida:=public.registrar_venda(ta,ca,ua,'PRAZO',null,7,itens,chave);
    if v_venda_id<>repetida then raise exception 'Falha na repetição'; end if;
    bloqueado:=false;
    begin
      perform public.registrar_venda(ta,ca,ua,'PRAZO',null,8,itens,chave);
    exception when raise_exception then bloqueado:=sqlerrm like 'Tentativa já registrada%'; end;
    if not bloqueado then raise exception 'Chave reutilizada com dados diferentes'; end if;
    bloqueado:=false;
    begin
      perform public.registrar_venda(tb,cb,ub,'PRAZO',null,7,itens,gen_random_uuid());
    exception when raise_exception then bloqueado:=sqlerrm like 'Sessão inválida%'; end;
    if not bloqueado then raise exception 'Acesso entre lojas'; end if;
    bloqueado:=false;
    begin
      perform public.registrar_venda(ta,ca,ub,'PRAZO',null,7,itens,gen_random_uuid());
    exception when raise_exception then bloqueado:=sqlerrm like 'O vendedor deve%'; end;
    if not bloqueado then raise exception 'Vendedor substituído'; end if;
    bloqueado:=false;
    begin
      perform public.registrar_venda(ta,ca,ua,'PRAZO',null,7,
        jsonb_build_array(jsonb_build_object('produto_id',pb,'quantidade',1,'preco',5)),gen_random_uuid());
    exception when raise_exception then bloqueado:=sqlerrm like 'Produto inválido%'; end;
    if not bloqueado then raise exception 'Produto de outra loja'; end if;
    bloqueado:=false;
    begin
      perform public.obter_proximo_numero_venda(tb);
    exception when insufficient_privilege then bloqueado:=true; end;
    if not bloqueado then raise exception 'Contador acessível'; end if;
    bloqueado:=false;
    begin
      insert into public.item_venda(venda_id,produto_id,quantidade,preco_unitario,valor_total)
        values(v_venda_id,pa,1,5,5);
    exception when insufficient_privilege then bloqueado:=true; end;
    if not bloqueado then raise exception 'Item inserido diretamente'; end if;
    bloqueado:=false;
    begin
      perform public.cancelar_venda(v_venda_id,'Teste de permissão');
    exception when raise_exception then bloqueado:=sqlerrm like 'Apenas gerentes%'; end;
    if not bloqueado then raise exception 'Vendedor cancelou venda'; end if;
    execute 'reset role';
    if (select quantidade_estoque from public.produto where id=pa)<>8 or
       (select saldo from public.venda where id=v_venda_id)<>10 or
       (select count(*) from public.romaneio where venda_id=v_venda_id)<>1 or
       (select count(*) from public.historico where entidade_id=v_venda_id)<>1 then
      raise exception 'Saldo, estoque, romaneio ou auditoria incorretos';
    end if;
    update public.usuario set perfil='GERENTE' where id=ua;
    execute 'set local role authenticated';
    perform public.cancelar_venda(v_venda_id,'Cancelamento de teste');
    perform public.cancelar_venda(v_venda_id,'Cancelamento de teste');
    execute 'reset role';
    if (select quantidade_estoque from public.produto where id=pa)<>10 or
       (select saldo from public.venda where id=v_venda_id)<>0 or
       (select status from public.venda where id=v_venda_id)<>'CANCELADA' or
       (select count(*) from public.historico where entidade_id=v_venda_id and tipo_operacao='CANCELAMENTO')<>1 or
       (select count(*) from public.movimentacao_estoque where tipo='CANCELAMENTO' and produto_id=pa)<>1 then
      raise exception 'Cancelamento não foi aplicado uma única vez';
    end if;
    execute 'set local role authenticated';
    perform public.configurar_politica_estoque(ta,'BLOQUEAR');
    bloqueado:=false;
    begin
      perform public.registrar_venda(ta,ca,ua,'PRAZO',null,7,
        jsonb_build_array(jsonb_build_object('produto_id',pa,'quantidade',11,'preco',5)),gen_random_uuid());
    exception when raise_exception then bloqueado:=sqlerrm like 'Estoque insuficiente%'; end;
    if not bloqueado then raise exception 'Política de estoque não aplicada'; end if;
    repetida:=public.registrar_venda(ta,ca,ua,'PRAZO',null,7,itens,gen_random_uuid());
    perform public.registrar_pagamento_financeiro(ca,repetida,5,'PIX',now(),'Teste',gen_random_uuid(),null);
    bloqueado:=false;
    begin
      perform public.cancelar_venda(repetida,'Venda com pagamento');
    exception when raise_exception then bloqueado:=sqlerrm like 'Cancelamento disponível%'; end;
    if not bloqueado then raise exception 'Venda paga parcialmente foi cancelada'; end if;
    execute 'reset role';
    if (select politica_estoque from public.tenant where id=ta)<>'BLOQUEAR' or
       (select quantidade_estoque from public.produto where id=pa)<>8 then
      raise exception 'Política ou estoque incorreto';
    end if;
    raise exception using errcode='ZX003',message='Teste aprovado';
  exception when sqlstate 'ZX003' then
    raise notice 'Vendas transacionais aprovadas';
  end;
end $teste$;
