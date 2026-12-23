import { useEffect, useRef, useState } from 'react'
import { cancelarVenda, type RomaneioVenda } from '../../services/VendaService'

const moeda = (valor: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor)

export function CancelamentoDialog({ venda, onClose, onSaved }: {
  venda: Pick<RomaneioVenda, 'id' | 'numeroVenda' | 'valorPago'>
  onClose: () => void
  onSaved: () => void
}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const trava = useRef(false)
  const [motivo, setMotivo] = useState('')
  const [confirmaEstorno, setConfirmaEstorno] = useState(false)
  const [confirmaEstoque, setConfirmaEstoque] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const valorPago = Math.max(0, venda.valorPago)
  const temValorPago = valorPago > 0
  useEffect(() => {
    const elemento = dialogo.current!
    elemento.showModal()
    return () => elemento.close()
  }, [])
  async function confirmar(evento: React.FormEvent) {
    evento.preventDefault()
    if (trava.current) return
    trava.current = true
    setSalvando(true)
    setErro('')
    try {
      await cancelarVenda(venda.id, motivo.trim(), confirmaEstorno, confirmaEstoque)
      onSaved()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível cancelar a venda.')
    } finally {
      trava.current = false
      setSalvando(false)
    }
  }
  return <dialog ref={dialogo} className="rom-dialog" aria-labelledby="cancelamento-titulo"
    onCancel={e => { e.preventDefault(); if (!salvando) onClose() }}>
    <form onSubmit={confirmar}>
      <header><h2 id="cancelamento-titulo">Cancelar venda #{venda.numeroVenda}</h2></header>
      <p>O saldo do cliente será recalculado, o estoque recomposto e o cancelamento mantido no histórico.</p>
      {temValorPago && <p>
        Serão estornados {moeda(valorPago)} dos recebimentos desta venda. Pagamentos compartilhados
        terão somente a parcela aplicada a este pedido removida dos valores ativos.
      </p>}
      <label className="rom-checkbox">
        <input type="checkbox" checked={confirmaEstoque} disabled={salvando}
          onChange={e => setConfirmaEstoque(e.target.checked)} />
        <span>Confirmo que os produtos foram recebidos e retornarão fisicamente ao estoque.</span>
      </label>
      {temValorPago && <label className="rom-checkbox">
        <input type="checkbox" checked={confirmaEstorno} disabled={salvando}
          onChange={e => setConfirmaEstorno(e.target.checked)} />
        <span>Confirmo que devolvi ao cliente {moeda(valorPago)}.</span>
      </label>}
      <label>Motivo
        <textarea required minLength={3} maxLength={2000} value={motivo}
          disabled={salvando} onChange={e => setMotivo(e.target.value)} />
      </label>
      {erro && <p role="alert" className="rom-error">{erro}</p>}
      <footer><button type="button" disabled={salvando} onClick={onClose}>Voltar</button>
        <button type="submit" disabled={salvando || motivo.trim().length < 3
          || !confirmaEstoque || (temValorPago && !confirmaEstorno)}>
          {salvando ? 'Cancelando…' : 'Confirmar cancelamento'}
        </button>
      </footer>
    </form>
  </dialog>
}
