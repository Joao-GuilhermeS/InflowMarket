import { useEffect, useRef, useState } from 'react'
import { cancelarVenda } from '../../services/VendaService'

export function CancelamentoDialog({ id, onClose, onSaved }: {
  id: string
  onClose: () => void
  onSaved: () => void
}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const trava = useRef(false)
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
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
      await cancelarVenda(id, motivo.trim())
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
      <header><h2 id="cancelamento-titulo">Cancelar venda</h2></header>
      <p>O estoque será recomposto e a dívida será baixada. O cancelamento ficará no histórico.</p>
      <label>Motivo
        <textarea required minLength={3} maxLength={2000} value={motivo}
          disabled={salvando} onChange={e => setMotivo(e.target.value)} />
      </label>
      {erro && <p role="alert" className="rom-error">{erro}</p>}
      <footer><button type="button" disabled={salvando} onClick={onClose}>Voltar</button>
        <button type="submit" disabled={salvando || motivo.trim().length < 3}>
          {salvando ? 'Cancelando…' : 'Confirmar cancelamento'}
        </button>
      </footer>
    </form>
  </dialog>
}
