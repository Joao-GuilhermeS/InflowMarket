export interface UsuarioOffline {
  id: string
  auth_user_id: string
  tenant_id: string | null
  nome: string
  email: string
  perfil: 'DESENVOLVEDOR' | 'GERENTE' | 'VENDEDOR'
}

export interface OfflineGrant {
  usuario: UsuarioOffline
  verifiedAt: number
  expiresAt: number
}

const key = 'inflowmarket-offline-grant-v1'
const duration = 8 * 60 * 60 * 1000

export function criarGrant(usuario: UsuarioOffline, now = Date.now()): OfflineGrant | undefined {
  if (!usuario.tenant_id || !usuario.id || !usuario.auth_user_id) return undefined
  return { usuario: { ...usuario }, verifiedAt: now, expiresAt: now + duration }
}

export function validarGrant(value: unknown, now = Date.now()): value is OfflineGrant {
  if (!value || typeof value !== 'object') return false
  const grant = value as OfflineGrant
  const u = grant.usuario
  return Boolean(u && typeof u.id === 'string' && typeof u.auth_user_id === 'string' &&
    typeof u.tenant_id === 'string' && u.tenant_id && typeof u.nome === 'string' &&
    typeof u.email === 'string' && ['DESENVOLVEDOR', 'GERENTE', 'VENDEDOR'].includes(u.perfil) &&
    Number.isFinite(grant.verifiedAt) && Number.isFinite(grant.expiresAt) &&
    grant.verifiedAt <= now && grant.expiresAt === grant.verifiedAt + duration && now < grant.expiresAt)
}

export function limparGrant(): void {
  localStorage.removeItem(key)
  sessionStorage.removeItem(key)
}

export function salvarGrant(usuario: UsuarioOffline): void {
  const grant = criarGrant(usuario)
  limparGrant()
  if (!grant) return
  const storage = sessionStorage.getItem('inflowmarket-keep-connected') === 'false' ? sessionStorage : localStorage
  storage.setItem(key, JSON.stringify(grant))
}

export function lerGrant(): OfflineGrant | undefined {
  try {
    const raw = sessionStorage.getItem(key) ?? localStorage.getItem(key)
    if (!raw) return undefined
    const grant: unknown = JSON.parse(raw)
    if (validarGrant(grant)) return grant
    limparGrant()
  } catch {
    limparGrant()
  }
  return undefined
}
