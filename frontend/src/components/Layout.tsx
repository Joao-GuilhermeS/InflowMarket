import { useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { AppShell } from './layout/app-shell'
import { useAuth } from '../context/useAuth'
import { supabase } from '../lib/supabase'
import { lerCatalogo } from '../offline/catalog'

function Layout() {
  const { usuario, sair, acessoOffline } = useAuth()
  const [tenantInfo, setTenantInfo] = useState<{
    tenantId: string
    logo?: string | null
    name: string
    error: boolean
  } | null>(null)

  useEffect(() => {
    let active = true

    async function loadTenantName() {
      if (!usuario?.tenant_id) return
      if (acessoOffline) {
        const catalogo = await lerCatalogo({ tenantId: usuario.tenant_id, userId: usuario.id })
        if (active) setTenantInfo({ tenantId: usuario.tenant_id, logo: catalogo?.loja.logo_url || catalogo?.loja.logo, name: catalogo?.loja.nome ?? '', error: !catalogo })
        return
      }

      const { data, error } = await supabase
        .from('tenant')
        .select('nome,logo_url,logo')
        .eq('id', usuario.tenant_id)
        .single()

      if (!active) return

      if (error) {
        console.error('Erro ao carregar a loja:', error.message)
        setTenantInfo({
          tenantId: usuario.tenant_id,
          name: '',
          error: true,
        })
        return
      }

      setTenantInfo({
        tenantId: usuario.tenant_id,
        name: data.nome, logo: data.logo_url || data.logo,
        error: false,
      })
    }

    void loadTenantName()

    return () => {
      active = false
    }
  }, [usuario?.tenant_id, usuario?.id, acessoOffline])

  const tenantName =
    tenantInfo && tenantInfo.tenantId === usuario?.tenant_id
      ? tenantInfo.name
      : ''
  const tenantError =
    Boolean(
      tenantInfo &&
        tenantInfo.tenantId === usuario?.tenant_id &&
        tenantInfo.error,
    )

  const initials = usuario?.nome
    ?.split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')

  return (
    <AppShell
      hasTenant={Boolean(usuario?.tenant_id)}
      initials={initials || 'IM'}
      onSignOut={() => void sair()}
      tenantError={tenantError}
      tenantLogo={tenantInfo?.tenantId === usuario?.tenant_id ? tenantInfo?.logo : null}
      tenantName={tenantName || 'InflowMarket'}
      userName={usuario?.nome ?? 'Usuário'}
      userProfile={usuario?.perfil ?? 'USUÁRIO'}
      sidebarUserProfile={usuario?.perfil ?? 'Sem perfil'}
    >
      <Outlet />
    </AppShell>
  )
}

export default Layout
