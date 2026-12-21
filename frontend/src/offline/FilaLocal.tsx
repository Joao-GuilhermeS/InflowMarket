import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { listarVendasLocais, tentarVendaNovamente, type OfflineScope, type VendaLocal } from './database'
import { filaAlterada } from './sync'
import { ReciboLocal, type DadosReciboLocal } from './ReciboLocal'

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

export function FilaLocal({ scope, sales, acessoOffline }: {
  scope: OfflineScope; sales: VendaLocal[]; acessoOffline: boolean
}) {
  const [online, setOnline] = useState(navigator.onLine)
  const [imprimir, setImprimir] = useState<VendaLocal | null>(null)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update); window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])
  const pendentes = sales.filter(s => s.status !== 'synced')
  const conflitos = pendentes.filter(s => s.status === 'conflict').length
  const recentes = [...sales].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
  async function tentar(id: string) {
    if (await tentarVendaNovamente(scope, id)) window.dispatchEvent(new Event(filaAlterada))
  }
  return (
    <details className="offline-queue">
      <summary>
        {acessoOffline || !online ? 'Modo offline' : 'Rede disponível'} · {pendentes.length} pendente(s)
        {conflitos > 0 && ` · ${conflitos} em revisão`}
      </summary>
      <p>A sincronização ocorre com o sistema aberto e a sessão validada.</p>
      {recentes.length === 0 && <p>Nenhuma venda local neste dispositivo.</p>}
      <ul>{recentes.filter((s, i) => s.status !== 'synced' || i < 20).map(s => (
        <li key={s.id}>
          <span>{new Date(s.occurredAt).toLocaleString('pt-BR')} · {s.id.slice(0, 8)} · {
            { pending: 'Pendente', syncing: 'Sincronizando', synced: 'Sincronizada', conflict: 'Revisão' }[s.status]
          }</span>
          {s.lastError && <small>{s.lastError}</small>}
          {s.status === 'conflict' && <button type="button" onClick={() => void tentar(s.id)}>Tentar novamente</button>}
          {s.status !== 'synced' && <button type="button" onClick={() => setImprimir(s)}>Imprimir provisório</button>}
        </li>
      ))}</ul>
      {imprimir && <div className="offline-queue-print">
        <button type="button" onClick={() => { window.print(); setImprimir(null) }}>Imprimir</button>
        <button type="button" onClick={() => setImprimir(null)}>Fechar</button>
        <ReciboLocal id={imprimir.id} data={imprimir.occurredAt} recibo={imprimir.receipt as DadosReciboLocal} />
      </div>}
    </details>
  )
}
