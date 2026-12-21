import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { listarVendasLocais, type OfflineScope, type VendaLocal } from './database'

export function useFilaLocal(scope?: OfflineScope) {
  const [result, setResult] = useState<{ key: string; sales: VendaLocal[] }>({ key: '', sales: [] })
  const tenantId = scope?.tenantId
  const userId = scope?.userId
  useEffect(() => {
    if (!tenantId || !userId) return
    const subscription = liveQuery(() => listarVendasLocais({ tenantId, userId })).subscribe({
      next: sales => setResult({ key: `${tenantId}:${userId}`, sales }),
      error: error => console.error('Falha ao consultar a fila local.', error),
    })
    return () => subscription.unsubscribe()
  }, [tenantId, userId])
  return result.key === `${tenantId}:${userId}` ? result.sales : []
}

