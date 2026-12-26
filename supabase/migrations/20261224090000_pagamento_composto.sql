alter type public.forma_pagamento add value if not exists 'COMPOSTO';

create table inflow_private.venda_pagamento_composto (
  tenant_id uuid not null references public.tenant(id),
  chave uuid not null,
  usuario_id uuid not null references public.usuario(id),
  dados jsonb not null,
  venda_id uuid not null unique references public.venda(id),
  primary key (tenant_id, chave)
);
revoke all on inflow_private.venda_pagamento_composto from public, anon, authenticated;
alter table inflow_private.venda_pagamento_composto enable row level security;

create function public.registrar_venda_composta(
  p_tenant_id uuid,
  p_cliente_id uuid,
  p_vendedor_id uuid,
  p_tipo text,
  p_forma text,
  p_prazo integer,
  p_itens jsonb,
  p_chave uuid,
  p_pix_conta_id uuid,
  p_pagamentos jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario public.usuario%rowtype;
  v_tentativa inflow_private.venda_pagamento_composto%rowtype;
  v_venda public.venda%rowtype;
  v_pagamento public.pagamento%rowtype;
  v_conta_pix public.tenant_pix_conta%rowtype;
  v_parte jsonb;
  v_forma text;
  v_forma_inicial text;
  v_valor numeric;
  v_total_pagamentos numeric := 0;
  v_tem_pix boolean := false;
  v_pagamento_id uuid;
  v_quantidade_pagamentos integer;
  v_dados jsonb;
begin
  select * into v_usuario
  from public.usuario
  where auth_user_id = auth.uid() and ativo and excluido_em is null;
  if v_usuario.id is null or not public.tem_acesso_tenant(p_tenant_id) then
    raise exception 'Sessão inválida ou sem acesso à loja.';
  end if;
  if p_tipo is distinct from 'AVISTA' or p_chave is null then
    raise exception 'Pagamento composto exige venda à vista e identificador válido.';
  end if;
  if jsonb_typeof(p_pagamentos) is distinct from 'array' then
    raise exception 'Informe os métodos e valores do pagamento composto.';
  end if;
  if jsonb_array_length(p_pagamentos) not between 2 and 3 then
    raise exception 'Selecione pelo menos dois métodos de pagamento.';
  end if;

  v_forma_inicial := p_pagamentos->0->>'forma';
  if p_forma is distinct from v_forma_inicial then
    raise exception 'A forma principal deve corresponder ao primeiro método informado.';
  end if;
  if (select count(distinct x->>'forma')
      from jsonb_array_elements(p_pagamentos) x) <> jsonb_array_length(p_pagamentos) then
    raise exception 'Cada método de pagamento deve aparecer uma única vez.';
  end if;

  for v_parte in select x from jsonb_array_elements(p_pagamentos) x loop
    v_forma := v_parte->>'forma';
    if v_forma is null or v_forma not in ('DINHEIRO', 'CARTAO', 'PIX') then
      raise exception 'Forma de pagamento inválida.';
    end if;
    v_valor := (v_parte->>'valor')::numeric;
    if v_valor is null or v_valor::text in ('NaN', 'Infinity', '-Infinity')
       or v_valor <= 0 or v_valor <> round(v_valor, 2) then
      raise exception 'Informe um valor positivo com até duas casas decimais para cada método.';
    end if;
    v_total_pagamentos := v_total_pagamentos + v_valor;
    v_tem_pix := v_tem_pix or v_forma = 'PIX';
  end loop;

  v_dados := jsonb_build_object(
    'cliente', p_cliente_id,
    'vendedor', p_vendedor_id,
    'tipo', p_tipo,
    'forma', p_forma,
    'prazo', p_prazo,
    'itens', p_itens,
    'pagamentos', p_pagamentos,
    'pix_conta', p_pix_conta_id
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_tenant_id::text || ':' || p_chave::text, 0)
  );

  select * into v_tentativa
  from inflow_private.venda_pagamento_composto
  where tenant_id = p_tenant_id and chave = p_chave;
  if found then
    if v_tentativa.usuario_id <> v_usuario.id or v_tentativa.dados <> v_dados then
      raise exception 'Tentativa já registrada com outros dados.';
    end if;
    return v_tentativa.venda_id;
  end if;
  if exists (
    select 1 from inflow_private.venda_tentativa
    where tenant_id = p_tenant_id and chave = p_chave
  ) then
    raise exception 'A chave já foi utilizada por uma venda sem pagamento composto.';
  end if;
  if v_tem_pix then
    if p_pix_conta_id is null then
      raise exception 'Selecione a conta Pix que recebeu o pagamento.';
    end if;
    select * into v_conta_pix
    from public.tenant_pix_conta
    where id = p_pix_conta_id and tenant_id = p_tenant_id and ativo
    for share;
    if not found then
      raise exception 'Conta Pix inválida ou inativa para esta loja.';
    end if;
  elsif p_pix_conta_id is not null then
    raise exception 'Informe uma conta Pix apenas quando a composição incluir Pix.';
  end if;

  v_pagamento_id := public.registrar_venda(
    p_tenant_id,
    p_cliente_id,
    p_vendedor_id,
    p_tipo,
    p_forma,
    p_prazo,
    p_itens,
    p_chave,
    case when p_forma = 'PIX' then p_pix_conta_id else null end
  );

  select * into v_venda from public.venda where id = v_pagamento_id for update;
  if v_venda.id is null or v_venda.status <> 'PAGA' or v_venda.valor_pago <> v_venda.valor_total then
    raise exception 'A venda não foi finalizada como paga.';
  end if;
  if v_total_pagamentos <> v_venda.valor_total then
    raise exception 'A soma dos métodos deve ser igual ao total da venda (%).', v_venda.valor_total;
  end if;

  select count(*), (array_agg(p.id order by p.id))[1]
  into v_quantidade_pagamentos, v_pagamento_id
  from public.pagamento p
  where p.tenant_id = p_tenant_id
    and p.cliente_id = p_cliente_id
    and p.status = 'REGISTRADO'
    and p.forma_pagamento::text = p_forma
    and p.valor = v_venda.valor_total
    and p.observacao = 'Pagamento referente à venda ' || v_venda.numero::text
    and p.venda_referencia_id is null
    and not exists (
      select 1 from public.pagamento_aplicacao a where a.pagamento_id = p.id
    );
  if v_quantidade_pagamentos <> 1 then
    raise exception 'Não foi possível identificar um único recebimento original da venda.';
  end if;

  select * into v_pagamento from public.pagamento where id = v_pagamento_id for update;
  v_parte := p_pagamentos->0;
  v_forma := v_parte->>'forma';
  v_valor := (v_parte->>'valor')::numeric;
  update public.pagamento
  set valor = v_valor,
      forma_pagamento = v_forma::public.forma_pagamento,
      data = v_venda.data_venda,
      pix_destino = case when v_forma = 'PIX' then v_conta_pix.pix_key else null end,
      venda_referencia_id = v_venda.id
  where id = v_pagamento.id;
  insert into public.pagamento_aplicacao(pagamento_id, venda_id, valor_aplicado)
  values(v_pagamento.id, v_venda.id, v_valor);

  for v_parte in
    select x.value
    from jsonb_array_elements(p_pagamentos) with ordinality as x(value, ordem)
    where x.ordem > 1
    order by x.ordem
  loop
    v_forma := v_parte->>'forma';
    v_valor := (v_parte->>'valor')::numeric;
    insert into public.pagamento(
      tenant_id, cliente_id, usuario_id, valor, forma_pagamento, data,
      observacao, status, chave_registro, pix_destino, venda_referencia_id
    )
    values(
      p_tenant_id, p_cliente_id, v_usuario.id, v_valor,
      v_forma::public.forma_pagamento, v_venda.data_venda,
      'Pagamento referente à venda ' || v_venda.numero::text,
      'REGISTRADO', pg_catalog.gen_random_uuid(),
      case when v_forma = 'PIX' then v_conta_pix.pix_key else null end,
      v_venda.id
    )
    returning id into v_pagamento_id;
    insert into public.pagamento_aplicacao(pagamento_id, venda_id, valor_aplicado)
    values(v_pagamento_id, v_venda.id, v_valor);
  end loop;

  update public.venda
  set forma_pagamento = 'COMPOSTO'::public.forma_pagamento,
      data_atualizacao = now()
  where id = v_venda.id;

  insert into public.historico(
    tenant_id, usuario_id, entidade, entidade_id, tipo_operacao, descricao, valor_novo
  )
  values(
    p_tenant_id,
    v_usuario.id,
    'venda',
    v_venda.id,
    'PAGAMENTO_COMPOSTO',
    'Pagamento composto registrado no fechamento da venda.',
    jsonb_build_object('total', v_venda.valor_total, 'pagamentos', p_pagamentos)
  );
  insert into inflow_private.venda_pagamento_composto(tenant_id, chave, usuario_id, dados, venda_id)
  values(p_tenant_id, p_chave, v_usuario.id, v_dados, v_venda.id);

  return v_venda.id;
end
$$;
revoke all on function public.registrar_venda_composta(uuid, uuid, uuid, text, text, integer, jsonb, uuid, uuid, jsonb)
  from public, anon;
grant execute on function public.registrar_venda_composta(uuid, uuid, uuid, text, text, integer, jsonb, uuid, uuid, jsonb)
  to authenticated;

create function public.registrar_venda_composta_offline(
  p_tenant_id uuid,
  p_cliente_id uuid,
  p_vendedor_id uuid,
  p_tipo text,
  p_forma text,
  p_prazo integer,
  p_itens jsonb,
  p_chave uuid,
  p_terminal_id uuid,
  p_ocorrida_em timestamptz,
  p_operador_id uuid,
  p_pix_conta_id uuid,
  p_pagamentos jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario uuid;
  v_origem inflow_private.venda_origem%rowtype;
  v_venda uuid;
begin
  if p_chave is null or p_terminal_id is null or p_ocorrida_em is null
     or not pg_catalog.isfinite(p_ocorrida_em)
     or p_ocorrida_em > now() + interval '10 minutes'
     or p_ocorrida_em < timestamptz '2000-01-01 00:00:00+00' then
    raise exception 'Origem da venda inválida. Verifique o relógio do terminal.';
  end if;
  select id into v_usuario
  from public.usuario
  where auth_user_id = auth.uid() and ativo and excluido_em is null;
  if v_usuario is null or v_usuario is distinct from p_operador_id
     or not public.tem_acesso_tenant(p_tenant_id) then
    raise exception 'Sessão inválida ou sem acesso à loja.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_tenant_id::text || ':' || p_chave::text, 0)
  );
  select * into v_origem
  from inflow_private.venda_origem
  where tenant_id = p_tenant_id and chave = p_chave;
  if found then
    if v_origem.usuario_id <> v_usuario or v_origem.terminal_id <> p_terminal_id
       or v_origem.ocorrida_em <> p_ocorrida_em then
      raise exception 'Origem já registrada com outros dados.';
    end if;
    return public.registrar_venda_composta(
      p_tenant_id, p_cliente_id, p_vendedor_id, p_tipo, p_forma,
      p_prazo, p_itens, p_chave, p_pix_conta_id, p_pagamentos
    );
  end if;
  if p_ocorrida_em < now() - interval '30 days' then
    raise exception 'Venda com mais de 30 dias exige conciliação manual.';
  end if;

  v_venda := public.registrar_venda_composta(
    p_tenant_id, p_cliente_id, p_vendedor_id, p_tipo, p_forma,
    p_prazo, p_itens, p_chave, p_pix_conta_id, p_pagamentos
  );
  update public.venda
  set data_venda = p_ocorrida_em,
      data_vencimento = null,
      data_atualizacao = now()
  where id = v_venda;
  update public.pagamento
  set data = p_ocorrida_em
  where venda_referencia_id = v_venda;
  insert into inflow_private.venda_origem(
    tenant_id, chave, venda_id, usuario_id, terminal_id, ocorrida_em
  )
  values(p_tenant_id, p_chave, v_venda, v_usuario, p_terminal_id, p_ocorrida_em);
  insert into public.historico(
    tenant_id, usuario_id, entidade, entidade_id, tipo_operacao, descricao
  )
  values(
    p_tenant_id, v_usuario, 'venda', v_venda, 'FINALIZACAO',
    'Origem local composta registrada. Terminal ' || p_terminal_id::text ||
      ', chave ' || p_chave::text
  );
  return v_venda;
end
$$;
revoke all on function public.registrar_venda_composta_offline(uuid, uuid, uuid, text, text, integer, jsonb, uuid, uuid, timestamptz, uuid, uuid, jsonb)
  from public, anon;
grant execute on function public.registrar_venda_composta_offline(uuid, uuid, uuid, text, text, integer, jsonb, uuid, uuid, timestamptz, uuid, uuid, jsonb)
  to authenticated;

create function public.conciliar_venda_composta_offline(
  p_tenant_id uuid,
  p_cliente_id uuid,
  p_vendedor_id uuid,
  p_tipo text,
  p_forma text,
  p_prazo integer,
  p_itens jsonb,
  p_chave uuid,
  p_terminal_id uuid,
  p_ocorrida_em timestamptz,
  p_operador_id uuid,
  p_motivo text,
  p_entrega_confirmada boolean,
  p_pix_conta_id uuid,
  p_pagamentos jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ator public.usuario%rowtype;
  v_dados jsonb;
  v_venda uuid;
begin
  select * into v_ator
  from public.usuario
  where auth_user_id = auth.uid() and ativo and excluido_em is null;
  if v_ator.id is null or v_ator.perfil not in ('GERENTE', 'DESENVOLVEDOR')
     or not public.tem_acesso_tenant(p_tenant_id)
     or v_ator.id is distinct from p_operador_id then
    raise exception 'Conciliação exige o gerente da sessão original com acesso à loja.';
  end if;
  if p_entrega_confirmada is distinct from true or p_motivo is null
     or length(trim(p_motivo)) not between 10 and 1000 then
    raise exception 'Confirme a entrega e informe um motivo de 10 a 1000 caracteres.';
  end if;
  if p_chave is null then
    raise exception 'Identificador da tentativa obrigatório.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_tenant_id::text || ':' || p_chave::text, 0)
  );
  if exists (
    select 1 from inflow_private.venda_origem
    where tenant_id = p_tenant_id and chave = p_chave
  ) then
    return public.registrar_venda_composta_offline(
      p_tenant_id, p_cliente_id, p_vendedor_id, p_tipo, p_forma,
      p_prazo, p_itens, p_chave, p_terminal_id, p_ocorrida_em,
      p_operador_id, p_pix_conta_id, p_pagamentos
    );
  end if;

  v_dados := jsonb_build_object(
    'cliente', p_cliente_id,
    'vendedor', p_vendedor_id,
    'tipo', p_tipo,
    'forma', p_forma,
    'prazo', p_prazo,
    'itens', p_itens
  );
  if p_forma = 'PIX' and p_pix_conta_id is not null then
    v_dados := v_dados || jsonb_build_object('pix_conta', p_pix_conta_id);
  end if;
  insert into inflow_private.venda_conciliacao_estoque(
    tenant_id, chave, usuario_id, terminal_id, ocorrida_em, motivo, dados
  )
  values(
    p_tenant_id, p_chave, v_ator.id, p_terminal_id, p_ocorrida_em,
    trim(p_motivo), v_dados
  );
  v_venda := public.registrar_venda_composta_offline(
    p_tenant_id, p_cliente_id, p_vendedor_id, p_tipo, p_forma,
    p_prazo, p_itens, p_chave, p_terminal_id, p_ocorrida_em,
    p_operador_id, p_pix_conta_id, p_pagamentos
  );
  update inflow_private.venda_conciliacao_estoque
  set venda_id = v_venda
  where tenant_id = p_tenant_id and chave = p_chave;
  insert into public.historico(
    tenant_id, usuario_id, entidade, entidade_id, tipo_operacao, descricao
  )
  values(
    p_tenant_id, v_ator.id, 'venda', v_venda, 'FINALIZACAO',
    'Conciliação de estoque de venda offline composta. Chave ' ||
      p_chave::text || '. Motivo: ' || trim(p_motivo)
  );
  return v_venda;
end
$$;
revoke all on function public.conciliar_venda_composta_offline(uuid, uuid, uuid, text, text, integer, jsonb, uuid, uuid, timestamptz, uuid, text, boolean, uuid, jsonb)
  from public, anon;
grant execute on function public.conciliar_venda_composta_offline(uuid, uuid, uuid, text, text, integer, jsonb, uuid, uuid, timestamptz, uuid, text, boolean, uuid, jsonb)
  to authenticated;
