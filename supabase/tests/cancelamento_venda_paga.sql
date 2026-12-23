-- Executar em conexão administrativa de teste. Todas as fixtures são revertidas.
do $teste$
declare
  t uuid:=gen_random_uuid();
  auth_id uuid:=gen_random_uuid();
  u uuid:=gen_random_uuid();
  c uuid:=gen_random_uuid();
  produto_prazo uuid:=gen_random_uuid();
  produto_avista uuid:=gen_random_uuid();
  venda_paga uuid;
  venda_parcial uuid;
  venda_avista uuid;
  pagamento_compartilhado uuid;
  pagamento_avista uuid;
  itens_prazo jsonb;
  itens_avista jsonb;
  bloqueado boolean;
begin
  begin
    insert into public.tenant(id,nome) values(t,'Teste de cancelamento');
    insert into auth.users(id,aud,role,email)
      values(auth_id,'authenticated','authenticated',auth_id::text || '@validation.invalid');
    insert into public.usuario(id,auth_user_id,tenant_id,nome,email,perfil)
      values(u,auth_id,t,'Gerente de teste',auth_id::text || '@validation.invalid','GERENTE');
    insert into public.cliente(id,tenant_id,nome) values(c,t,'Cliente de teste');
    insert into public.produto(id,tenant_id,nome,unidade,quantidade_estoque)
      values
        (produto_prazo,t,'Produto a prazo','UN',10),
        (produto_avista,t,'Produto à vista','UN',5);

    perform set_config('request.jwt.claim.sub',auth_id::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_id,'role','authenticated')::text,true);
    execute 'set local role authenticated';

    itens_prazo:=jsonb_build_array(jsonb_build_object(
      'produto_id',produto_prazo,'quantidade',1,'preco',100
    ));
    venda_paga:=public.registrar_venda(t,c,u,'PRAZO',null,7,itens_prazo,gen_random_uuid());
    venda_parcial:=public.registrar_venda(t,c,u,'PRAZO',null,7,itens_prazo,gen_random_uuid());
    execute 'reset role';
    update public.venda set data_venda=now()-interval '1 minute' where id=venda_paga;
    execute 'set local role authenticated';
    pagamento_compartilhado:=public.registrar_pagamento_financeiro(
      c,venda_paga,150,'PIX',now(),'Pagamento compartilhado',gen_random_uuid(),null
    );

    bloqueado:=false;
    begin
      perform public.cancelar_venda(venda_paga,'Estorno sem confirmação',false,true);
    exception when raise_exception then
      bloqueado:=sqlerrm like 'Cancelamento disponível%';
    end;
    if not bloqueado then raise exception 'Venda paga cancelada sem confirmação do estorno'; end if;
    if (select quantidade_estoque from public.produto where id=produto_prazo)<>8
      or (select valor from public.pagamento where id=pagamento_compartilhado)<>150
      or (select status from public.venda where id=venda_paga)<>'PAGA' then
      raise exception 'A tentativa bloqueada alterou estoque, recebimento ou venda';
    end if;

    perform public.cancelar_venda(venda_paga,'Estorno parcial compartilhado',true,true);
    perform public.cancelar_venda(venda_paga,'Repetição idempotente',false,false);
    if (select quantidade_estoque from public.produto where id=produto_prazo)<>9
      or (select status from public.venda where id=venda_paga)<>'CANCELADA'
      or (select valor_pago from public.venda where id=venda_paga)<>0
      or (select valor from public.pagamento where id=pagamento_compartilhado)<>50
      or (select status from public.pagamento where id=pagamento_compartilhado)<>'REGISTRADO'
      or (select coalesce(sum(valor_aplicado),0) from public.pagamento_aplicacao where venda_id=venda_paga)<>0
      or (select coalesce(sum(valor_aplicado),0) from public.pagamento_aplicacao where venda_id=venda_parcial)<>50
      or (select saldo_devedor from public.conta_cliente where cliente_id=c)<>50
      or (select count(*) from public.historico where entidade_id=venda_paga and tipo_operacao='CANCELAMENTO')<>1
      or (select count(*) from public.movimentacao_correcao
        where entidade='recebimento' and entidade_id=pagamento_compartilhado)<>1 then
      raise exception 'Estorno parcial, saldo, estoque ou auditoria incorretos';
    end if;

    perform public.cancelar_venda(venda_parcial,'Estorno do saldo restante',true,true);
    if (select quantidade_estoque from public.produto where id=produto_prazo)<>10
      or (select status from public.venda where id=venda_parcial)<>'CANCELADA'
      or (select valor_pago from public.venda where id=venda_parcial)<>0
      or (select status from public.pagamento where id=pagamento_compartilhado)<>'CANCELADO'
      or (select saldo_devedor from public.conta_cliente where cliente_id=c)<>0 then
      raise exception 'Estorno integral do pagamento compartilhado incorreto';
    end if;

    itens_avista:=jsonb_build_array(jsonb_build_object(
      'produto_id',produto_avista,'quantidade',1,'preco',20
    ));
    venda_avista:=public.registrar_venda(
      t,c,u,'AVISTA','DINHEIRO',null,itens_avista,gen_random_uuid()
    );
    select id into pagamento_avista
    from public.pagamento
    where tenant_id=t and cliente_id=c
      and observacao='Pagamento referente à venda ' || (
        select numero::text from public.venda where id=venda_avista
      )
      and status='REGISTRADO';
    if pagamento_avista is null then raise exception 'Recebimento legado da venda à vista não encontrado'; end if;

    bloqueado:=false;
    begin
      perform public.cancelar_venda(venda_avista,'Estorno legado sem confirmação',false,true);
    exception when raise_exception then
      bloqueado:=sqlerrm like 'Cancelamento disponível%';
    end;
    if not bloqueado then raise exception 'Venda à vista cancelada sem confirmação do estorno'; end if;

    perform public.cancelar_venda(venda_avista,'Estorno de venda à vista legada',true,true);
    perform public.cancelar_venda(venda_avista,'Repetição idempotente',false,false);
    execute 'reset role';

    if (select quantidade_estoque from public.produto where id=produto_avista)<>5
      or (select status from public.venda where id=venda_avista)<>'CANCELADA'
      or (select valor_pago from public.venda where id=venda_avista)<>0
      or (select status from public.pagamento where id=pagamento_avista)<>'CANCELADO'
      or (select count(*) from public.historico where entidade_id=venda_avista and tipo_operacao='CANCELAMENTO')<>1
      or (select coalesce(sum(valor),0) from public.pagamento where cliente_id=c and status='REGISTRADO')<>0 then
      raise exception 'Cancelamento da venda à vista legada ou saldo financeiro incorreto';
    end if;

    raise exception using errcode='ZX003',message='Teste aprovado';
  exception when sqlstate 'ZX003' then
    raise notice 'Cancelamento de vendas pagas aprovado';
  end;
end
$teste$;
