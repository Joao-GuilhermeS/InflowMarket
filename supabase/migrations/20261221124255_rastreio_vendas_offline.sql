-- Metadados de origem ficam na mesma transação da venda consolidada.
create table inflow_private.venda_origem (
  tenant_id uuid not null references public.tenant(id),
  chave uuid not null,
  venda_id uuid not null unique references public.venda(id),
  usuario_id uuid not null references public.usuario(id),
  terminal_id uuid not null,
  ocorrida_em timestamptz not null,
  recebida_em timestamptz not null default clock_timestamp(),
  primary key (tenant_id, chave)
);
alter table inflow_private.venda_origem enable row level security;
revoke all on inflow_private.venda_origem from public, anon, authenticated;

create function public.registrar_venda_offline(
  p_tenant_id uuid, p_cliente_id uuid, p_vendedor_id uuid,
  p_tipo text, p_forma text, p_prazo integer, p_itens jsonb, p_chave uuid,
  p_terminal_id uuid, p_ocorrida_em timestamptz, p_operador_id uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_venda uuid;
  v_usuario uuid;
  v_origem inflow_private.venda_origem%rowtype;
begin
  if p_chave is null or p_terminal_id is null or p_ocorrida_em is null or
     not isfinite(p_ocorrida_em) or p_ocorrida_em > now() + interval '10 minutes' or
     p_ocorrida_em < timestamptz '2000-01-01 00:00:00+00' then
    raise exception 'Origem da venda inválida. Verifique o relógio do terminal.';
  end if;
  select id into v_usuario from public.usuario
    where auth_user_id = auth.uid() and ativo and excluido_em is null;
  if v_usuario is null or v_usuario is distinct from p_operador_id or not public.tem_acesso_tenant(p_tenant_id) then
    raise exception 'Sessão inválida ou sem acesso à loja.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':' || p_chave::text, 0));
  select * into v_origem from inflow_private.venda_origem
    where tenant_id = p_tenant_id and chave = p_chave;
  if found then
    if v_origem.usuario_id <> v_usuario or v_origem.terminal_id <> p_terminal_id or
       v_origem.ocorrida_em <> p_ocorrida_em then
      raise exception 'Origem já registrada com outros dados.';
    end if;
    -- A RPC original também confere o conteúdo e a autorização da tentativa.
    return public.registrar_venda(p_tenant_id, p_cliente_id, p_vendedor_id,
      p_tipo, p_forma, p_prazo, p_itens, p_chave);
  end if;
  if exists(select 1 from inflow_private.venda_tentativa
    where tenant_id = p_tenant_id and chave = p_chave) then
    raise exception 'Chave já utilizada por outra origem.';
  end if;
  v_venda := public.registrar_venda(p_tenant_id, p_cliente_id, p_vendedor_id,
    p_tipo, p_forma, p_prazo, p_itens, p_chave);
  update public.venda set data_venda = p_ocorrida_em,
    data_vencimento = case when p_tipo = 'PRAZO'
      then (p_ocorrida_em at time zone 'America/Sao_Paulo')::date + p_prazo else null end
    where id = v_venda;
  insert into inflow_private.venda_origem(tenant_id, chave, venda_id, usuario_id, terminal_id, ocorrida_em)
    values(p_tenant_id, p_chave, v_venda, v_usuario, p_terminal_id, p_ocorrida_em);
  insert into public.historico(tenant_id, usuario_id, entidade, entidade_id, tipo_operacao, descricao)
    values(p_tenant_id, v_usuario, 'venda', v_venda, 'FINALIZACAO',
      'Origem local registrada. Terminal ' || p_terminal_id::text || ', chave ' || p_chave::text);
  return v_venda;
end $$;
revoke all on function public.registrar_venda_offline(uuid,uuid,uuid,text,text,integer,jsonb,uuid,uuid,timestamptz,uuid)
  from public, anon;
grant execute on function public.registrar_venda_offline(uuid,uuid,uuid,text,text,integer,jsonb,uuid,uuid,timestamptz,uuid)
  to authenticated;
