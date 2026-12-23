-- Verifica privilégios de instalações novas com exposição automática desativada.
do $teste$
begin
  if not has_table_privilege('authenticated','public.produto','SELECT') or
     not has_table_privilege('authenticated','public.cliente','SELECT') or
     not has_table_privilege('authenticated','public.usuario','SELECT') or
     not has_table_privilege('authenticated','public.tenant','SELECT') then
    raise exception 'Catálogo indisponível para authenticated';
  end if;
  if has_column_privilege('authenticated','public.produto','quantidade_estoque','UPDATE') or
     has_table_privilege('authenticated','public.venda','INSERT') or
     has_table_privilege('authenticated','public.item_venda','INSERT') or
     has_table_privilege('authenticated','public.movimentacao_estoque','INSERT') then
    raise exception 'Escrita direta em venda ou estoque';
  end if;
  if has_table_privilege('anon','public.produto','SELECT') or
     has_table_privilege('anon','public.venda','TRUNCATE') or
     has_function_privilege('anon','public.get_current_usuario()','EXECUTE') or
     has_function_privilege('anon','public.registrar_venda_offline(uuid,uuid,uuid,text,text,integer,jsonb,uuid,uuid,timestamptz,uuid,uuid)','EXECUTE') then
    raise exception 'Acesso anônimo indevido';
  end if;
  if not has_function_privilege('authenticated','public.registrar_venda_offline(uuid,uuid,uuid,text,text,integer,jsonb,uuid,uuid,timestamptz,uuid,uuid)','EXECUTE') or
     not has_function_privilege('service_role','public.gerenciar_equipe_tenant(uuid,uuid,text,uuid,jsonb)','EXECUTE') then
    raise exception 'RPC necessária indisponível';
  end if;
  if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r' and c.relname in
      ('tenant','usuario','cliente','produto','venda','item_venda','movimentacao_estoque')
      and not c.relrowsecurity) then
    raise exception 'RLS desativada em tabela protegida';
  end if;
  raise notice 'Privilégios da API aprovados';
end $teste$;
