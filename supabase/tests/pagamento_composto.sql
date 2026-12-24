-- Executar em banco de homologação após as migrações. As fixtures são revertidas.
do $teste$
declare
  loja uuid := gen_random_uuid();
  auth_id uuid := gen_random_uuid();
  operador uuid := gen_random_uuid();
  cliente uuid := gen_random_uuid();
  produto uuid := gen_random_uuid();
  conta_pix uuid := gen_random_uuid();
  chave uuid := gen_random_uuid();
  chave_offline uuid := gen_random_uuid();
  terminal uuid := gen_random_uuid();
  ocorreu_em timestamptz := now() - interval '1 day';
  itens jsonb;
  pagamentos jsonb;
  venda_id uuid;
  repetida uuid;
  venda_offline_id uuid;
  bloqueado boolean;
begin
  begin
    insert into public.tenant(id, nome) values(loja, 'Loja composta');
    insert into auth.users(id, aud, role, email)
      values(auth_id, 'authenticated', 'authenticated', auth_id::text || '@validation.invalid');
    insert into public.usuario(id, auth_user_id, tenant_id, nome, email, perfil)
      values(operador, auth_id, loja, 'Operador', auth_id::text || '@validation.invalid', 'VENDEDOR');
    insert into public.cliente(id, tenant_id, nome) values(cliente, loja, 'Cliente');
    insert into public.produto(id, tenant_id, nome, unidade, quantidade_estoque)
      values(produto, loja, 'Produto', 'UN', 20);
    insert into public.tenant_pix_conta(id, tenant_id, nome, pix_key, pix_receiver_name, pix_city)
      values(conta_pix, loja, 'Conta principal', 'financeiro@example.com', 'Loja composta', 'SAO PAULO');

    itens := jsonb_build_array(jsonb_build_object('produto_id', produto, 'quantidade', 1, 'preco', 17));
    pagamentos := jsonb_build_array(
      jsonb_build_object('forma', 'DINHEIRO', 'valor', 10),
      jsonb_build_object('forma', 'PIX', 'valor', 7)
    );
    perform set_config('request.jwt.claim.sub', auth_id::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', auth_id, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';

    venda_id := public.registrar_venda_composta(
      loja, cliente, operador, 'AVISTA', 'DINHEIRO', null, itens, chave, conta_pix, pagamentos
    );
    repetida := public.registrar_venda_composta(
      loja, cliente, operador, 'AVISTA', 'DINHEIRO', null, itens, chave, conta_pix, pagamentos
    );
    if venda_id <> repetida then raise exception 'Repetição retornou outra venda'; end if;

    bloqueado := false;
    begin
      perform public.registrar_venda_composta(
        loja, cliente, operador, 'AVISTA', 'DINHEIRO', null, itens, chave, conta_pix,
        jsonb_build_array(
          jsonb_build_object('forma', 'DINHEIRO', 'valor', 11),
          jsonb_build_object('forma', 'PIX', 'valor', 6)
        )
      );
    exception when raise_exception then
      bloqueado := sqlerrm like 'Tentativa já registrada%';
    end;
    if not bloqueado then raise exception 'Chave reutilizada com outros valores'; end if;

    bloqueado := false;
    begin
      perform public.registrar_venda_composta(
        loja, cliente, operador, 'AVISTA', 'DINHEIRO', null, itens, gen_random_uuid(), conta_pix,
        jsonb_build_array(
          jsonb_build_object('forma', 'DINHEIRO', 'valor', 10),
          jsonb_build_object('forma', 'PIX', 'valor', 6)
        )
      );
    exception when raise_exception then
      bloqueado := sqlerrm like 'A soma dos métodos%';
    end;
    if not bloqueado then raise exception 'Soma diferente do total foi aceita'; end if;

    venda_offline_id := public.registrar_venda_composta_offline(
      loja, cliente, operador, 'AVISTA', 'DINHEIRO', null, itens, chave_offline,
      terminal, ocorreu_em, operador, conta_pix, pagamentos
    );
    repetida := public.registrar_venda_composta_offline(
      loja, cliente, operador, 'AVISTA', 'DINHEIRO', null, itens, chave_offline,
      terminal, ocorreu_em, operador, conta_pix, pagamentos
    );
    if venda_offline_id <> repetida then raise exception 'Repetição offline retornou outra venda'; end if;

    execute 'reset role';
    if (select forma_pagamento::text from public.venda where id = venda_id) <> 'COMPOSTO'
       or (select valor_pago from public.venda where id = venda_id) <> 17
       or (select saldo from public.venda where id = venda_id) <> 0
       or (select count(*) from public.pagamento where venda_referencia_id = venda_id) <> 2
       or (select sum(valor) from public.pagamento where venda_referencia_id = venda_id) <> 17
       or (select count(*) from public.pagamento_aplicacao where venda_id = venda_id) <> 2
       or (select sum(valor_aplicado) from public.pagamento_aplicacao where venda_id = venda_id) <> 17
       or not exists (
         select 1 from public.pagamento
         where venda_referencia_id = venda_id and forma_pagamento::text = 'DINHEIRO' and valor = 10
       )
       or not exists (
         select 1 from public.pagamento
         where venda_referencia_id = venda_id and forma_pagamento::text = 'PIX'
           and valor = 7 and pix_destino = 'financeiro@example.com'
       ) then
      raise exception 'Venda online composta foi registrada incorretamente ou duplicada';
    end if;

    if (select data_venda from public.venda where id = venda_offline_id) <> ocorreu_em
       or (select count(*) from public.pagamento where venda_referencia_id = venda_offline_id) <> 2
       or exists (
         select 1 from public.pagamento
         where venda_referencia_id = venda_offline_id and data <> ocorreu_em
       ) then
      raise exception 'Venda composta offline perdeu a data ou duplicou recebimentos';
    end if;
    if (select count(*) from public.venda where tenant_id = loja) <> 2 then
      raise exception 'A idempotência criou vendas duplicadas';
    end if;

    raise exception using errcode = 'ZX005', message = 'Teste aprovado';
  exception when sqlstate 'ZX005' then
    raise notice 'Pagamentos compostos aprovados';
  end;
end
$teste$;
