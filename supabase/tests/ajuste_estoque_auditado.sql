-- Exercita ajustes de estoque, autorização, validação e trilha de auditoria.
do $teste$
declare
  loja uuid := gen_random_uuid();
  outra uuid := gen_random_uuid();
  auth_gerente uuid := gen_random_uuid();
  auth_vendedor uuid := gen_random_uuid();
  auth_externo uuid := gen_random_uuid();
  gerente uuid := gen_random_uuid();
  vendedor uuid := gen_random_uuid();
  produto_teste uuid := gen_random_uuid();
  produto_externo uuid := gen_random_uuid();
  movimentacao uuid;
  resultado jsonb;
  rejeitado boolean;
begin
  begin
    insert into public.tenant(id, nome) values
      (loja, 'Ajuste estoque teste'),
      (outra, 'Outra loja ajuste');
    insert into auth.users(id, aud, role, email) values
      (auth_gerente, 'authenticated', 'authenticated', auth_gerente::text || '@validation.invalid'),
      (auth_vendedor, 'authenticated', 'authenticated', auth_vendedor::text || '@validation.invalid'),
      (auth_externo, 'authenticated', 'authenticated', auth_externo::text || '@validation.invalid');
    insert into public.usuario(id, auth_user_id, tenant_id, nome, email, perfil) values
      (gerente, auth_gerente, loja, 'Gerente', auth_gerente::text || '@validation.invalid', 'GERENTE'),
      (vendedor, auth_vendedor, loja, 'Vendedor', auth_vendedor::text || '@validation.invalid', 'VENDEDOR'),
      (gen_random_uuid(), auth_externo, outra, 'Gerente externo', auth_externo::text || '@validation.invalid', 'GERENTE');
    insert into public.produto(id, tenant_id, nome, unidade, quantidade_estoque) values
      (produto_teste, loja, 'Cebola Roxa CX2', 'SC', 57),
      (produto_externo, outra, 'Produto externo', 'SC', 10);

    perform set_config('request.jwt.claim.sub', auth_gerente::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', auth_gerente, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';

    resultado := public.registrar_ajuste_estoque(produto_teste, 15, 'BAIXA', 'contagem fisica');
    movimentacao := (resultado->>'id')::uuid;
    if (resultado->>'saldo_anterior')::numeric <> 57
      or (resultado->>'saldo_posterior')::numeric <> 42 then
      raise exception 'Saldo retornado pelo ajuste incorreto';
    end if;

    execute 'reset role';
    if (select quantidade_estoque from public.produto where id = produto_teste) <> 42
      or not exists (
        select 1 from public.movimentacao_estoque
        where produto_id = produto_teste and tipo = 'AJUSTE'
          and quantidade = 15 and saldo_anterior = 57 and saldo_posterior = 42
          and motivo = 'contagem fisica' and usuario_id = gerente
      )
      or not exists (
        select 1 from public.historico
        where entidade = 'produto' and entidade_id = produto_teste
          and tipo_operacao = 'AJUSTE_ESTOQUE' and descricao = 'contagem fisica'
          and (valor_anterior->>'quantidade_estoque')::numeric = 57
          and (valor_novo->>'quantidade_estoque')::numeric = 42
      ) then
      raise exception 'Saldo ou trilha de auditoria do ajuste incorretos';
    end if;

    rejeitado := false;
    begin
      update public.movimentacao_estoque set motivo = 'alteração indevida'
      where id = movimentacao;
    exception when raise_exception then
      rejeitado := sqlerrm = 'O histórico de estoque é imutável.';
    end;
    if not rejeitado then raise exception 'Movimentação de estoque foi alterada'; end if;

    perform set_config('request.jwt.claim.sub', auth_gerente::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', auth_gerente, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';

    rejeitado := false;
    begin
      perform public.registrar_ajuste_estoque(produto_teste, 43, 'BAIXA', 'contagem fisica');
    exception when raise_exception then
      rejeitado := sqlerrm = 'A baixa excede o estoque disponível.';
    end;
    if not rejeitado then raise exception 'Baixa maior que o saldo disponível foi aceita'; end if;

    rejeitado := false;
    begin
      perform public.registrar_ajuste_estoque(produto_externo, 1, 'BAIXA', 'contagem fisica');
    exception when raise_exception then
      rejeitado := sqlerrm = 'Produto não encontrado ou sem acesso à loja.';
    end;
    if not rejeitado then raise exception 'Ajuste de produto de outro tenant foi aceito'; end if;

    rejeitado := false;
    begin
      perform public.registrar_ajuste_estoque(produto_teste, 1, 'BAIXA', ' ');
    exception when raise_exception then
      rejeitado := sqlerrm = 'Informe o motivo do ajuste.';
    end;
    if not rejeitado then raise exception 'Ajuste sem motivo foi aceito'; end if;

    perform set_config('request.jwt.claim.sub', auth_vendedor::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', auth_vendedor, 'role', 'authenticated')::text, true);
    rejeitado := false;
    begin
      perform public.registrar_ajuste_estoque(produto_teste, 1, 'BAIXA', 'contagem fisica');
    exception when raise_exception then
      rejeitado := sqlerrm like 'Ajustes de estoque disponíveis apenas%';
    end;
    if not rejeitado then raise exception 'Vendedor realizou ajuste de estoque'; end if;

    execute 'reset role';
    raise exception using errcode = 'ZX004', message = 'Teste aprovado';
  exception when sqlstate 'ZX004' then
    raise notice 'Ajustes de estoque auditados aprovados';
  end;
end
$teste$;
