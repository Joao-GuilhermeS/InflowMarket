import { useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { filaAlterada, sincronizarFila } from './sync'

export function SyncCoordinator() {
  const { usuario, user, acessoOffline } = useAuth()
  const tenantId = usuario?.tenant_id
  const userId = usuario?.id
  const authUserId = user?.id
  useEffect(() => {
    if (!tenantId || !userId || !authUserId || acessoOffline) return
    let running = false
    const run = () => {
      if (running) return
      running = true
      void sincronizarFila({ tenantId, userId }, authUserId)
        .catch(error => console.error('Falha na sincronização local.', error))
        .finally(() => { running = false })
    }
    run()
    const timer = window.setInterval(run, 15_000)
    window.addEventListener('online', run)
    window.addEventListener('focus', run)
    window.addEventListener(filaAlterada, run)
    // A fila também é consultada periodicamente após uma nova venda.
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', run)
      window.removeEventListener('focus', run)
      window.removeEventListener(filaAlterada, run)
    }
  }, [tenantId, userId, authUserId, acessoOffline])
  return null
}

