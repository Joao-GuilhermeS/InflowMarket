import { useEffect, useState } from 'react'
import { useAuth } from '../context/useAuth'
import { tentarVendaNovamente, type OfflineScope, type VendaLocal } from './database'
import { conciliarVendaLocal, filaAlterada } from './sync'
import { ReciboLocal, type DadosReciboLocal } from './ReciboLocal'

export function FilaLocal({ scope, sales, acessoOffline }: {
  scope: OfflineScope; sales: VendaLocal[]; acessoOffline: boolean
}) {
  const { usuario } = useAuth()
  const podeConciliar = usuario?.id === scope.userId &&
    (usuario.perfil === 'GERENTE' || usuario.perfil === 'DESENVOLVEDOR')
  const [online, setOnline] = useState(navigator.onLine)
  const [imprimir, setImprimir] = useState<VendaLocal | null>(null)
  const [conciliar, setConciliar] = useState<VendaLocal | null>(null)
  const [motivo, setMotivo] = useState('')
  const [confirmado, setConfirmado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [mensagem, setMensagem] = useState('')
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
  async function confirmarConciliacao() {
    if (!conciliar || enviando || !confirmado || motivo.trim().length < 10) return
    setEnviando(true); setMensagem('')
    try {
      await conciliarVendaLocal(scope, conciliar.id, motivo)
      setConciliar(null)
      setMensagem('Venda conciliada e registrada.')
    } catch (error) {
      setMensagem(error instanceof Error ? error.message : 'Falha na conciliação. Confira a conexão e tente novamente.')
    } finally { setEnviando(false) }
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
          {s.status === 'conflict' && s.lastError?.startsWith('Estoque insuficiente') && podeConciliar &&
            <button type="button" disabled={!online || acessoOffline} onClick={() => {
              setConciliar(s); setMotivo(''); setConfirmado(false); setMensagem('')
            }}>Conciliar estoque</button>}
          {s.status !== 'synced' && <button type="button" onClick={() => setImprimir(s)}>Imprimir provisório</button>}
        </li>
      ))}</ul>
      {mensagem && <p role="status">{mensagem}</p>}
      {conciliar && <form onSubmit={event => { event.preventDefault(); void confirmarConciliacao() }}>
        <h3>Conciliar venda {conciliar.id.slice(0, 8)}</h3>
        <p>Cliente: {(conciliar.receipt as DadosReciboLocal).cliente}</p>
        <ul>{(conciliar.receipt as DadosReciboLocal).itens?.map((item, index) =>
          <li key={index}>{item.nome} · {item.quantidade} {item.unidade}</li>)}</ul>
        <p>Confira a entrega e o estoque físico. O registro pode deixar o saldo negativo. Regularize a entrada real de estoque separadamente.</p>
        <label>Motivo da divergência
          <textarea value={motivo} onChange={event => setMotivo(event.target.value)}
            minLength={10} maxLength={1000} required />
        </label>
        <label><input type="checkbox" checked={confirmado} onChange={event => setConfirmado(event.target.checked)} />
          Confirmo que esta venda foi entregue e conferi a divergência de estoque.
        </label>
        <button type="submit" disabled={enviando || !online || acessoOffline || !confirmado || motivo.trim().length < 10}>
          {enviando ? 'Conciliando…' : 'Confirmar conciliação'}
        </button>
        <button type="button" disabled={enviando} onClick={() => { setConciliar(null); setMensagem('') }}>Cancelar</button>
      </form>}
      {imprimir && <div className="offline-queue-print">
        <button type="button" onClick={() => { window.print(); setImprimir(null) }}>Imprimir</button>
        <button type="button" onClick={() => setImprimir(null)}>Fechar</button>
        <ReciboLocal id={imprimir.id} data={imprimir.occurredAt} recibo={imprimir.receipt as DadosReciboLocal} />
      </div>}
    </details>
  )
}
