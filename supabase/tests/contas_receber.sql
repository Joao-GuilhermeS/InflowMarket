-- Run with an administrative SQL connection. All fixtures and payments are
-- rolled back by the inner subtransaction, including on assertion failure.
do $validation$
declare
  tenant_a uuid := gen_random_uuid(); tenant_b uuid := gen_random_uuid();
  auth_manager uuid := gen_random_uuid(); auth_seller uuid := gen_random_uuid();
  manager_id uuid := gen_random_uuid(); seller_id uuid := gen_random_uuid();
  client_a uuid := gen_random_uuid(); client_b uuid := gen_random_uuid();
  order_a uuid := gen_random_uuid(); order_b uuid := gen_random_uuid(); order_foreign uuid := gen_random_uuid();
  key_a uuid := gen_random_uuid(); payment_a uuid; repeated_id uuid;
  transaction_date timestamptz := now();
  rejected boolean;
begin
  begin
    insert into public.tenant(id,nome) values(tenant_a,'__finance_validation_a__'),(tenant_b,'__finance_validation_b__');
    insert into auth.users(id,aud,role,email) values
      (auth_manager,'authenticated','authenticated',auth_manager::text || '@validation.invalid'),
      (auth_seller,'authenticated','authenticated',auth_seller::text || '@validation.invalid');
    insert into public.usuario(id,auth_user_id,tenant_id,nome,email,perfil) values
      (manager_id,auth_manager,tenant_a,'Finance validation manager',auth_manager::text || '@validation.invalid','GERENTE'),
      (seller_id,auth_seller,tenant_a,'Finance validation seller',auth_seller::text || '@validation.invalid','VENDEDOR');
    insert into public.cliente(id,tenant_id,nome) values(client_a,tenant_a,'__finance_validation_client__'),(client_b,tenant_b,'__finance_validation_foreign__');
    insert into public.conta_cliente(cliente_id,saldo_devedor) values(client_a,300),(client_b,50);
    insert into public.venda(id,tenant_id,cliente_id,vendedor_id,numero,data_venda,tipo_venda,prazo_dias,data_vencimento,valor_total,valor_pago,saldo,status) values
      (order_a,tenant_a,client_a,manager_id,1,now()-interval '10 days','PRAZO',5,current_date-5,100,0,100,'VENCIDA'),
      (order_b,tenant_a,client_a,manager_id,2,now()-interval '5 days','PRAZO',30,current_date+25,200,0,200,'EM_ABERTO'),
      (order_foreign,tenant_b,client_b,manager_id,1,now()-interval '2 days','PRAZO',30,current_date+28,50,0,50,'EM_ABERTO');
    perform set_config('request.jwt.claim.sub',auth_manager::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_manager,'role','authenticated')::text,true);
    execute 'set local role authenticated';

    -- Both a selected oldest order and a selected newer order use FIFO when exceeded.
    for tentativa in 1..2 loop
      begin
        execute 'reset role';
        update public.venda set valor_total=6480,saldo=6480 where id=order_a;
        update public.venda set valor_total=1000,saldo=1000 where id=order_b;
        update public.conta_cliente set saldo_devedor=7480 where cliente_id=client_a;
        execute 'set local role authenticated';
        payment_a := public.registrar_pagamento_financeiro(client_a,case when tentativa=1 then order_a else order_b end,7000,'PIX',transaction_date,'Excedente FIFO',key_a,null);
        if (select saldo from public.venda where id=order_a) <> 0 or
           (select saldo from public.venda where id=order_b) <> 480 or
           (select saldo_devedor from public.conta_cliente where cliente_id=client_a) <> 480 or
           not exists(select 1 from public.pagamento_aplicacao where pagamento_id=payment_a and venda_id=order_a and valor_aplicado=6480) or
           not exists(select 1 from public.pagamento_aplicacao where pagamento_id=payment_a and venda_id=order_b and valor_aplicado=520) or
           not exists(select 1 from public.historico where entidade_id=payment_a and valor_novo->>'criterio'='FIFO' and jsonb_array_length(valor_novo->'aplicacoes')=2) then
          raise exception 'FAIL: over-order FIFO allocation or audit';
        end if;
        repeated_id := public.registrar_pagamento_financeiro(client_a,case when tentativa=1 then order_a else order_b end,7000,'PIX',transaction_date,'Excedente FIFO',key_a,null);
        if repeated_id <> payment_a then raise exception 'FAIL: over-order retry duplicated'; end if;
        raise exception using errcode='ZX003',message='FIFO scenario passed';
      exception when sqlstate 'ZX003' then null;
      end;
    end loop;

    -- Exact business example, isolated so the original FIFO regression runs unchanged.
    begin
      execute 'reset role';
      update public.venda set valor_total=1000,saldo=1000 where id in (order_a,order_b);
      insert into public.venda(id,tenant_id,cliente_id,vendedor_id,numero,data_venda,tipo_venda,prazo_dias,data_vencimento,valor_total,valor_pago,saldo,status)
        values(key_a,tenant_a,client_a,manager_id,3,now()-interval '1 day','PRAZO',30,current_date+29,1000,0,1000,'EM_ABERTO');
      update public.conta_cliente set saldo_devedor=3000 where cliente_id=client_a;
      execute 'set local role authenticated';
      payment_a := public.registrar_pagamento_financeiro(client_a,key_a,500,'PIX',transaction_date,'Partial third order',key_a,null);
      if (select saldo from public.venda where id=order_a) <> 1000 or
         (select saldo from public.venda where id=order_b) <> 1000 or
         (select saldo from public.venda where id=key_a) <> 500 or
         (select valor_pago from public.venda where id=key_a) <> 500 or
         (select saldo_devedor from public.conta_cliente where cliente_id=client_a) <> 2500 or
         (select count(*) from public.pagamento_aplicacao where pagamento_id=payment_a) <> 1 or
         not exists(select 1 from public.pagamento_aplicacao where pagamento_id=payment_a and venda_id=key_a and valor_aplicado=500) or
         not exists(select 1 from public.historico where entidade_id=payment_a and valor_novo->>'venda_id'=key_a::text) then
        raise exception 'FAIL: targeted partial changed unrelated debts or lost history';
      end if;
      repeated_id := public.registrar_pagamento_financeiro(client_a,key_a,500,'PIX',transaction_date,'Partial third order',key_a,null);
      if repeated_id <> payment_a then raise exception 'FAIL: targeted retry duplicated'; end if;
      rejected := false;
      begin
        perform public.registrar_pagamento_financeiro(client_a,order_b,500,'PIX',transaction_date,'Partial third order',key_a,null);
      exception when raise_exception then rejected := sqlerrm like 'Esta tentativa%'; end;
      if not rejected then raise exception 'FAIL: retry changed destination'; end if;
      rejected := false;
      begin
        perform public.registrar_pagamento_financeiro(client_a,key_a,2501,'PIX',transaction_date,'',gen_random_uuid(),null);
      exception when raise_exception then rejected := sqlerrm like 'O pagamento excede%'; end;
      if not rejected then raise exception 'FAIL: targeted overpayment accepted'; end if;
      perform public.registrar_pagamento_financeiro(client_a,null,2500,'PIX',transaction_date,'Full remaining balance',gen_random_uuid(),null);
      if exists(select 1 from public.venda where cliente_id=client_a and (saldo<>0 or status<>'PAGA')) or
         (select saldo_devedor from public.conta_cliente where cliente_id=client_a) <> 0 or
         (select count(distinct data) from public.pagamento where cliente_id=client_a) <> 1 then
        raise exception 'FAIL: general settlement did not clear all orders on transaction date';
      end if;
      raise exception using errcode='ZX002',message='Targeted scenario passed';
    exception when sqlstate 'ZX002' then null;
    end;

    payment_a := public.registrar_pagamento_financeiro(client_a,null,120,'PIX',transaction_date,'Validation partial',key_a,null);
    if (select saldo from public.venda where id=order_a) <> 0 or
       (select status from public.venda where id=order_a) <> 'PAGA' or
       (select saldo from public.venda where id=order_b) <> 180 or
       (select valor_pago from public.venda where id=order_b) <> 20 or
       (select saldo_devedor from public.conta_cliente where cliente_id=client_a) <> 180 or
       (select count(*) from public.pagamento_aplicacao where pagamento_id=payment_a) <> 2 or
       (select sum(valor_aplicado) from public.pagamento_aplicacao where pagamento_id=payment_a) <> 120 or
       (select count(*) from public.historico where entidade_id=payment_a) <> 1 then
      raise exception 'FAIL: partial FIFO, balances or audit';
    end if;
    repeated_id := public.registrar_pagamento_financeiro(client_a,null,120,'PIX',transaction_date,'Validation partial',key_a,null);
    if repeated_id <> payment_a or (select count(*) from public.pagamento where cliente_id=client_a) <> 1 then raise exception 'FAIL: idempotency'; end if;

    rejected := false;
    begin
      perform public.registrar_pagamento_financeiro(client_a,null,119,'PIX',transaction_date,'Validation partial',key_a,null);
    exception when raise_exception then rejected := sqlerrm like 'Esta tentativa%'; end;
    if not rejected then raise exception 'FAIL: altered idempotent request accepted'; end if;
    rejected := false;
    begin
      perform public.registrar_pagamento_financeiro(client_a,null,181,'PIX',transaction_date,'',gen_random_uuid(),null);
    exception when raise_exception then rejected := sqlerrm like 'O pagamento excede%'; end;
    if not rejected then raise exception 'FAIL: overpayment accepted'; end if;
    rejected := false;
    begin
      perform public.registrar_pagamento_financeiro(client_a,null,0,'PIX',transaction_date,'',gen_random_uuid(),null);
    exception when raise_exception then rejected := sqlerrm like 'Informe um valor positivo%'; end;
    if not rejected then raise exception 'FAIL: zero amount accepted'; end if;
    rejected := false;
    begin
      perform public.registrar_pagamento_financeiro(client_a,null,1.001,'PIX',transaction_date,'',gen_random_uuid(),null);
    exception when raise_exception then rejected := sqlerrm like 'Informe um valor positivo%'; end;
    if not rejected then raise exception 'FAIL: fractional cents accepted'; end if;
    rejected := false;
    begin
      perform public.registrar_pagamento_financeiro(client_a,null,1,'PIX',transaction_date+interval '1 day','',gen_random_uuid(),null);
    exception when raise_exception then rejected := sqlerrm like 'Data de pagamento%'; end;
    if not rejected then raise exception 'FAIL: future payment accepted'; end if;
    rejected := false;
    begin
      perform public.registrar_pagamento_financeiro(client_a,null,1,'PIX',transaction_date-interval '20 days','',gen_random_uuid(),null);
    exception when raise_exception then rejected := sqlerrm like 'O pagamento não pode ser anterior%'; end;
    if not rejected then raise exception 'FAIL: pre-purchase payment accepted'; end if;
    rejected := false;
    begin
      perform public.registrar_pagamento_financeiro(client_a,null,1,'PIX',transaction_date,'',gen_random_uuid(),'{"tipo":"text/html","nome":"bad.html","base64":"YQ=="}');
    exception when raise_exception then rejected := sqlerrm like 'Comprovante inválido%'; end;
    if not rejected then raise exception 'FAIL: invalid attachment accepted'; end if;
    rejected := false;
    begin
      perform public.registrar_pagamento_financeiro(client_b,null,1,'PIX',transaction_date,'',gen_random_uuid(),null);
    exception when raise_exception then rejected := sqlerrm like 'Cliente não encontrado%'; end;
    if not rejected or exists(select 1 from public.venda where id=order_foreign) then raise exception 'FAIL: tenant isolation'; end if;

    -- Transaction failures above must not have left any receipt or application.
    if (select count(*) from public.pagamento where cliente_id=client_a) <> 1 or
       (select saldo from public.venda where id=order_b) <> 180 then raise exception 'FAIL: failed writes were not atomic'; end if;

    perform public.registrar_pagamento_financeiro(client_a,order_b,180,'TRANSFERENCIA',transaction_date,'Validation settlement',gen_random_uuid(),'{"tipo":"application/pdf","nome":"validation.pdf","base64":"JVBERi0xLjQK"}');
    if (select saldo from public.venda where id=order_b) <> 0 or
       (select status from public.venda where id=order_b) <> 'PAGA' or
       (select saldo_devedor from public.conta_cliente where cliente_id=client_a) <> 0 or
       not exists(select 1 from public.pagamento where cliente_id=client_a and forma_pagamento='TRANSFERENCIA' and comprovante->>'nome'='validation.pdf') then
      raise exception 'FAIL: full order settlement, transfer or attachment';
    end if;

    perform set_config('request.jwt.claim.sub',auth_seller::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_seller,'role','authenticated')::text,true);
    rejected := false;
    begin
      perform public.registrar_pagamento_financeiro(client_a,null,1,'PIX',transaction_date,'',gen_random_uuid(),null);
    exception when raise_exception then rejected := sqlerrm like 'Apenas gerentes%'; end;
    if not rejected then raise exception 'FAIL: seller can write payments'; end if;
    if exists(select 1 from public.pagamento where cliente_id=client_a) then raise exception 'FAIL: seller can read administrative payments'; end if;

    execute 'reset role';
    if (select saldo from public.venda where id=order_foreign) <> 50 then raise exception 'FAIL: foreign order changed'; end if;
    -- This deliberate exception undoes every fixture and every test payment.
    raise exception using errcode='ZX001',message='Validation successful; rollback fixtures';
  exception when sqlstate 'ZX001' then null;
  end;
end $validation$;
select 'PASS: FIFO, partial/full settlement, transfer, attachment, idempotency, validation errors, atomicity, tenant isolation and seller permissions; fixtures rolled back' as result;
