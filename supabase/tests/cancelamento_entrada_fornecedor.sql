-- Exercita cancelamento de entrada, estorno financeiro, baixa de estoque,
-- pendência atendida por entradas futuras e isolamento. Os dados são revertidos.
do $teste$
declare
  loja uuid := gen_random_uuid();
  outra uuid := gen_random_uuid();
  auth_gerente uuid := gen_random_uuid();
  auth_vendedor uuid := gen_random_uuid();
  auth_externo uuid := gen_random_uuid();
  gerente uuid := gen_random_uuid();
  vendedor uuid := gen_random_uuid();
  gerente_externo uuid := gen_random_uuid();
  fornecedor uuid := gen_random_uuid();
  fornecedor_externo uuid := gen_random_uuid();
  produto_teste uuid := gen_random_uuid();
  entrada uuid := gen_random_uuid();
  entrada_seguinte uuid := gen_random_uuid();
  entrada_final uuid := gen_random_uuid();
  entrada_restrita uuid := gen_random_uuid();
  pagamento uuid;
  item uuid;
  resultado jsonb;
  lista jsonb;
  rejeitado boolean;
begin
  begin
    insert into public.tenant(id,nome) values
      (loja,'Cancelamento entrada teste'),
      (outra,'Outra loja cancelamento');
    insert into auth.users(id,aud,role,email) values
      (auth_gerente,'authenticated','authenticated',auth_gerente::text||'@validation.invalid'),
      (auth_vendedor,'authenticated','authenticated',auth_vendedor::text||'@validation.invalid'),
      (auth_externo,'authenticated','authenticated',auth_externo::text||'@validation.invalid');
    insert into public.usuario(id,auth_user_id,tenant_id,nome,email,perfil) values
      (gerente,auth_gerente,loja,'Gerente',auth_gerente::text||'@validation.invalid','GERENTE'),
      (vendedor,auth_vendedor,loja,'Vendedor',auth_vendedor::text||'@validation.invalid','VENDEDOR'),
      (gerente_externo,auth_externo,outra,'Gerente externo',auth_externo::text||'@validation.invalid','GERENTE');
    insert into public.fornecedor(id,tenant_id,nome) values
      (fornecedor,loja,'Fornecedor teste'),
      (fornecedor_externo,outra,'Fornecedor externo');
    insert into public.produto(id,tenant_id,nome,unidade) values
      (produto_teste,loja,'Produto cancelado','un');

    insert into public.entrada_mercadoria(id,tenant_id,fornecedor_id,usuario_id,data)
      values(entrada,loja,fornecedor,gerente,now()-interval '2 days');
    insert into public.item_entrada(entrada_id,produto_id,quantidade,custo_unitario,valor_total)
      values(entrada,produto_teste,10,10,100) returning id into item;

    perform set_config('request.jwt.claim.sub',auth_gerente::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_gerente,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    perform public.finalizar_entrada_mercadoria(entrada);
    pagamento := public.registrar_pagamento_fornecedor(
      entrada,(now() at time zone 'America/Sao_Paulo')::date,'PIX',40,gen_random_uuid(),'Pagamento teste'
    );

    execute 'reset role';
    update public.produto set quantidade_estoque=3 where id=produto_teste;
    execute 'set local role authenticated';

    rejeitado := false;
    begin
      perform public.cancelar_entrada_fornecedor(entrada,'Cancelamento de teste',true,true,39);
    exception when raise_exception then
      rejeitado := sqlerrm like 'Os pagamentos mudaram desde a prévia%';
    end;
    if not rejeitado then raise exception 'Cancelamento com prévia de pagamento desatualizada foi aceito'; end if;

    rejeitado := false;
    begin
      perform public.cancelar_entrada_fornecedor(entrada,'Cancelamento de teste',false,true,40);
    exception when raise_exception then
      rejeitado := sqlerrm like 'Confirme a devolução ou o crédito%';
    end;
    if not rejeitado then raise exception 'Cancelamento sem confirmação do estorno foi aceito'; end if;
    if not exists(select 1 from public.entrada_mercadoria where id=entrada and status='FINALIZADA')
      or not exists(select 1 from public.pagamento_fornecedor where id=pagamento and estornado_em is null)
      then raise exception 'Tentativa incompleta alterou a entrada ou o pagamento'; end if;

    rejeitado := false;
    begin
      perform public.cancelar_entrada_fornecedor(entrada,'Cancelamento de teste',true,false,40);
    exception when raise_exception then
      rejeitado := sqlerrm = 'Confirme a retirada do estoque disponível.';
    end;
    if not rejeitado then raise exception 'Cancelamento sem confirmação da retirada foi aceito'; end if;

    resultado := public.cancelar_entrada_fornecedor(entrada,'Compra lançada incorretamente',true,true,40);
    execute 'reset role';
    if (resultado->>'valor_estornado')::numeric <> 40
      or (resultado->'itens'->0->>'quantidade_retirada')::numeric <> 3
      or (resultado->'itens'->0->>'quantidade_pendente')::numeric <> 7
      then raise exception 'Resultado do cancelamento não corresponde ao estoque disponível'; end if;
    if not exists(select 1 from public.entrada_mercadoria where id=entrada and status='CANCELADA')
      or not exists(select 1 from public.produto where id=produto_teste and quantidade_estoque=0)
      or not exists(select 1 from public.pagamento_fornecedor where id=pagamento
        and estornado_em is not null and estornado_por=gerente and motivo_estorno='Compra lançada incorretamente')
      then raise exception 'Entrada, estoque ou pagamento não foram atualizados'; end if;
    if not exists(select 1 from public.movimentacao_estoque where item_entrada_id=item
        and tipo='CANCELAMENTO' and quantidade=3 and saldo_anterior=3 and saldo_posterior=0)
      or not exists(select 1 from public.estoque_reposicao_pendente where item_entrada_id=item
        and quantidade_reposicao=7 and quantidade_atendida=0 and criado_por=gerente)
      then raise exception 'Movimentação de estoque ou reposição pendente ausente'; end if;
    if exists(select 1 from public.contas_fornecedores where entrada_id=entrada)
      then raise exception 'Entrada cancelada continuou como débito do fornecedor'; end if;
    if not exists(select 1 from public.historico where entidade='entrada_mercadoria'
        and entidade_id=entrada and tipo_operacao='CANCELAMENTO'
        and descricao='Compra lançada incorretamente')
      then raise exception 'Auditoria do cancelamento ausente'; end if;

    perform set_config('request.jwt.claim.sub',auth_gerente::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_gerente,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    lista := public.listar_movimentacoes(loja,'cancelamento-entrada','Fornecedor teste',1,50);
    if not exists(select 1 from jsonb_array_elements(lista->'itens') i
        where i->>'tipo'='cancelamento-entrada' and i->>'status'='CANCELADA')
      then raise exception 'Cancelamento da entrada ausente nas movimentações'; end if;
    rejeitado := false;
    begin
      perform public.cancelar_entrada_fornecedor(entrada,'Repetição de teste',true,true,40);
    exception when raise_exception then
      rejeitado := sqlerrm = 'Somente entradas finalizadas podem ser canceladas.';
    end;
    if not rejeitado then raise exception 'Entrada cancelada foi processada novamente'; end if;

    execute 'reset role';
    insert into public.entrada_mercadoria(id,tenant_id,fornecedor_id,usuario_id,data)
      values(entrada_seguinte,loja,fornecedor,gerente,now());
    insert into public.item_entrada(entrada_id,produto_id,quantidade,custo_unitario,valor_total)
      values(entrada_seguinte,produto_teste,5,10,50);
    execute 'set local role authenticated';
    perform public.finalizar_entrada_mercadoria(entrada_seguinte);
    if not exists(select 1 from public.estoque_reposicao_pendente where item_entrada_id=item
        and quantidade_reposicao=7 and quantidade_atendida=5)
      then raise exception 'Entrada parcial não reduziu a reposição pendente'; end if;

    execute 'reset role';
    insert into public.entrada_mercadoria(id,tenant_id,fornecedor_id,usuario_id,data)
      values(entrada_final,loja,fornecedor,gerente,now());
    insert into public.item_entrada(entrada_id,produto_id,quantidade,custo_unitario,valor_total)
      values(entrada_final,produto_teste,2,10,20);
    execute 'set local role authenticated';
    perform public.finalizar_entrada_mercadoria(entrada_final);
    if not exists(select 1 from public.estoque_reposicao_pendente where item_entrada_id=item
        and quantidade_atendida=7)
      then raise exception 'Entrada seguinte não quitou a reposição pendente'; end if;

    execute 'reset role';
    insert into public.entrada_mercadoria(id,tenant_id,fornecedor_id,usuario_id,data)
      values(entrada_restrita,loja,fornecedor,gerente,now());
    insert into public.item_entrada(entrada_id,produto_id,quantidade,custo_unitario,valor_total)
      values(entrada_restrita,produto_teste,1,10,10);
    execute 'set local role authenticated';
    perform public.finalizar_entrada_mercadoria(entrada_restrita);

    perform set_config('request.jwt.claim.sub',auth_vendedor::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_vendedor,'role','authenticated')::text,true);
    rejeitado := false;
    begin
      perform public.cancelar_entrada_fornecedor(entrada_restrita,'Tentativa não autorizada',false,true,0);
    exception when raise_exception then
      rejeitado := sqlerrm = 'Acesso restrito a gerentes.';
    end;
    if not rejeitado then raise exception 'Vendedor conseguiu cancelar uma entrada'; end if;

    perform set_config('request.jwt.claim.sub',auth_externo::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',auth_externo,'role','authenticated')::text,true);
    rejeitado := false;
    begin
      perform public.cancelar_entrada_fornecedor(entrada_restrita,'Tentativa entre lojas',false,true,0);
    exception when raise_exception then
      rejeitado := sqlerrm = 'Entrada indisponível para esta conta.';
    end;
    if not rejeitado then raise exception 'Gerente de outra loja conseguiu cancelar a entrada'; end if;

    execute 'reset role';
    raise exception using errcode='ZX007',message='Teste aprovado';
  exception when sqlstate 'ZX007' then
    raise notice 'Cancelamento de entrada, estorno e reposição pendente aprovados';
  end;
end
$teste$;
