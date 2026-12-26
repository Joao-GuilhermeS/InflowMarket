alter table public.movimentacao_estoque
  add column motivo text;

create function inflow_private.bloquear_alteracao_movimentacao_estoque()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'O histórico de estoque é imutável.';
end
$$;

revoke all on function inflow_private.bloquear_alteracao_movimentacao_estoque()
  from public, anon, authenticated;

create trigger movimentacao_estoque_immutable
before update or delete on public.movimentacao_estoque
for each row execute function inflow_private.bloquear_alteracao_movimentacao_estoque();

create function public.registrar_ajuste_estoque(
  p_produto_id uuid,
  p_quantidade numeric,
  p_direcao text,
  p_motivo text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario public.usuario%rowtype;
  v_produto public.produto%rowtype;
  v_novo_saldo numeric(15,3);
  v_movimentacao_id uuid;
begin
  select * into v_usuario
  from public.usuario
  where auth_user_id = auth.uid()
    and ativo
    and excluido_em is null;

  if auth.uid() is null or v_usuario.id is null
    or v_usuario.perfil not in ('GERENTE', 'DESENVOLVEDOR') then
    raise exception 'Ajustes de estoque disponíveis apenas para gerentes e desenvolvedores.';
  end if;

  if p_produto_id is null then
    raise exception 'Selecione um produto.';
  end if;
  if p_quantidade is null or p_quantidade::text in ('NaN', 'Infinity', '-Infinity')
    or p_quantidade <= 0 or p_quantidade <> round(p_quantidade, 3) then
    raise exception 'Informe uma quantidade positiva com até três casas decimais.';
  end if;
  if p_direcao is null or p_direcao not in ('BAIXA', 'ACRESCIMO') then
    raise exception 'Tipo de ajuste inválido.';
  end if;
  if p_motivo is null or length(trim(p_motivo)) not between 3 and 2000 then
    raise exception 'Informe o motivo do ajuste.';
  end if;

  select * into v_produto
  from public.produto
  where id = p_produto_id
  for update;

  if v_produto.id is null or not public.tem_acesso_tenant(v_produto.tenant_id) then
    raise exception 'Produto não encontrado ou sem acesso à loja.';
  end if;

  v_novo_saldo := case p_direcao
    when 'BAIXA' then v_produto.quantidade_estoque - p_quantidade
    else v_produto.quantidade_estoque + p_quantidade
  end;
  if v_novo_saldo < 0 then
    raise exception 'A baixa excede o estoque disponível.';
  end if;

  update public.produto
  set quantidade_estoque = v_novo_saldo
  where id = v_produto.id;

  insert into public.movimentacao_estoque(
    tenant_id, produto_id, usuario_id, tipo, quantidade,
    saldo_anterior, saldo_posterior, motivo
  ) values (
    v_produto.tenant_id, v_produto.id, v_usuario.id, 'AJUSTE', p_quantidade,
    v_produto.quantidade_estoque, v_novo_saldo, trim(p_motivo)
  ) returning id into v_movimentacao_id;

  insert into public.historico(
    tenant_id, usuario_id, entidade, entidade_id, tipo_operacao,
    descricao, valor_anterior, valor_novo
  ) values (
    v_produto.tenant_id, v_usuario.id, 'produto', v_produto.id, 'AJUSTE_ESTOQUE',
    trim(p_motivo),
    jsonb_build_object('quantidade_estoque', v_produto.quantidade_estoque),
    jsonb_build_object(
      'quantidade_estoque', v_novo_saldo,
      'direcao', p_direcao,
      'quantidade', p_quantidade,
      'movimentacao_id', v_movimentacao_id
    )
  );

  return jsonb_build_object(
    'id', v_movimentacao_id,
    'produto_id', v_produto.id,
    'direcao', p_direcao,
    'quantidade', p_quantidade,
    'saldo_anterior', v_produto.quantidade_estoque,
    'saldo_posterior', v_novo_saldo
  );
end
$$;

revoke all on function public.registrar_ajuste_estoque(uuid, numeric, text, text)
  from public, anon, authenticated;
grant execute on function public.registrar_ajuste_estoque(uuid, numeric, text, text)
  to authenticated;
