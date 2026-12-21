-- Helpers de autorização só são necessários para sessões autenticadas.
revoke execute on function public.get_current_usuario(), public.get_current_tenant_id(),
  public.get_current_perfil(), public.is_desenvolvedor(),
  public.is_gerente_ou_desenvolvedor(), public.tem_acesso_tenant(uuid)
  from public, anon;
grant execute on function public.get_current_usuario(), public.get_current_tenant_id(),
  public.get_current_perfil(), public.is_desenvolvedor(),
  public.is_gerente_ou_desenvolvedor(), public.tem_acesso_tenant(uuid)
  to authenticated, service_role;
