-- Executar em conexão administrativa de teste. Todas as fixtures são revertidas.
do $teste$
declare
  ta uuid:=gen_random_uuid(); tb uuid:=gen_random_uuid();
  auth_a uuid:=gen_random_uuid();
  ua uuid:=gen_random_uuid(); ca uuid:=gen_random_uuid();
  pa uuid:=gen_random_uuid();
  conta_a uuid:=gen_random_uuid(); conta_b uuid:=gen_random_uuid();
  chave uuid:=gen_random_uuid(); venda_id uuid; repetida uuid;
  itens jsonb; bloqueado boolean;
begin
  begin
    insert into public.tenant(id,nome) values(ta,'Teste Pix A'),(tb,'Teste Pix B');
    insert into auth.users(id,aud,role,email)
      values(auth_a,'authenticated','authenticated',auth_a::text || '@validation.invalid');
    insert into public.usuario(id,auth_user_id,tenant_id,nome,email,perfil)
      values(ua,auth_a,ta,'Vendedor Pix',auth_a::text || '@validation.invalid','VENDEDOR');
    insert into public.cliente(id,tenant_id,nome) values(ca,ta,'Cliente Pix');
    insert into public.produto(id,tenant_id,nome,unidade,quantidade_estoque)
      values(pa,ta,'Produto Pix','UN',10);
    insert into public.tenant_pix_conta(id,tenant_id,nome,pix_key,pix_receiver_name,pix_city)
      values
        (conta_a,ta,'Conta principal','pix-a@validation.invalid','Loja A','SAO PAULO'),
        (gen_random_uuid(),ta,'Conta secundária','pix-a2@validation.invalid','Loja A','SAO PAULO'),
        (conta_b,tb,'Conta de outra loja','pix-b@validation.invalid','Loja B','SAO PAULO');
    perform set_config('request.jwt.claim.sub',auth_a::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_a,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    itens:=jsonb_build_array(jsonb_build_object('produto_id',pa,'quantidade',1,'preco',12.50));

    bloqueado:=false;
    begin
      perform public.registrar_venda(ta,ca,ua,'AVISTA','PIX',null,itens,gen_random_uuid(),null);
    exception when raise_exception then bloqueado:=sqlerrm like 'Selecione uma conta Pix%'; end;
    if not bloqueado then raise exception 'Venda Pix sem conta selecionada foi aceita com múltiplas contas'; end if;

    bloqueado:=false;
    begin
      perform public.registrar_venda(ta,ca,ua,'AVISTA','PIX',null,itens,gen_random_uuid(),conta_b);
    exception when raise_exception then bloqueado:=sqlerrm like 'Conta Pix inválida%'; end;
    if not bloqueado then raise exception 'Conta Pix de outro tenant foi aceita'; end if;

    venda_id:=public.registrar_venda(ta,ca,ua,'AVISTA','PIX',null,itens,chave,conta_a);
    repetida:=public.registrar_venda(ta,ca,ua,'AVISTA','PIX',null,itens,chave,conta_a);
    if venda_id<>repetida then raise exception 'Repetição idempotente Pix falhou'; end if;
    execute 'reset role';

    if not exists(select 1 from public.venda where id=venda_id
      and pix_conta_id=conta_a and pix_destino='pix-a@validation.invalid'
      and pix_recebedor='Loja A' and pix_cidade='SAO PAULO') then
      raise exception 'Snapshot da conta Pix não foi salvo na venda';
    end if;
    if not exists(select 1 from public.pagamento where cliente_id=ca
      and observacao like 'Pagamento referente à venda %'
      and pix_destino='pix-a@validation.invalid') then
      raise exception 'Destino Pix do recebimento não corresponde à venda';
    end if;
    raise exception using errcode='ZX004',message='Teste aprovado';
  exception when sqlstate 'ZX004' then
    raise notice 'Contas Pix por tenant aprovadas';
  end;
end $teste$;
