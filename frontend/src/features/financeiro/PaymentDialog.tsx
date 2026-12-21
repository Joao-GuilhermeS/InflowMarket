import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { formas, moeda, centavos, dia, dataCurta, somar, preverBaixa } from './model'
import type { VendaFinanceira } from './model'
import { registrarPagamento } from '../../services/FinanceiroService'
import type { Comprovante } from '../../services/FinanceiroService'
const horarioLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19)
const dataInvalida = (valor: string) => { const instante = new Date(valor).getTime(); return !Number.isFinite(instante) || instante > Date.now() }
export function PaymentDialog({ clienteId, nome, vendaId: inicial, vendas, onClose, onSaved }: { clienteId: string; nome: string; vendaId: string | null; vendas: VendaFinanceira[]; onClose: () => void; onSaved: () => void }) {
  const abertas = vendas.filter(v => v.cliente_id === clienteId && ['EM_ABERTO', 'VENCIDA'].includes(v.status) && v.saldo > 0)
  const [vendaId, setVendaId] = useState(inicial ?? '')
  const [referencia, setReferencia] = useState('')
  const selecionada = abertas.find(v => v.id === vendaId)
  const saldoTotal = somar(abertas.map(v => v.saldo))
  const saldo = selecionada?.saldo ?? saldoTotal
  const opcoes = abertas.filter(v => !referencia || dia(new Date(v.data_venda)) === referencia)
  const ref = useRef<HTMLDialogElement>(null)
  const trava = useRef(false)
  const [chave] = useState(() => crypto.randomUUID())
  const [valor, setValor] = useState(saldo.toFixed(2))
  const distribuicao = preverBaixa(abertas, selecionada, Number(valor))
  const [forma, setForma] = useState('PIX')
  const [instanteInicial] = useState(() => new Date())
  const [data, setData] = useState(() => horarioLocal(instanteInicial))
  const [dataEditada, setDataEditada] = useState(false)
  const [observacao, setObservacao] = useState('')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close() }, [])
  async function salvar(e: React.FormEvent) {
    e.preventDefault(); if (trava.current) return
    if (referencia && !selecionada) { setErro('Selecione uma compra desta data.'); return }
    const numero = Number(valor)
    if (!Number.isFinite(numero) || centavos(numero) <= 0 || centavos(numero) > centavos(saldoTotal)) { setErro('Informe um valor maior que zero e até o saldo total do cliente.'); return }
    if (dataInvalida(data)) { setErro('Informe uma data válida que não seja futura.'); return }
    if (arquivo && (arquivo.size > 2 * 1024 * 1024 || !['application/pdf', 'image/png', 'image/jpeg'].includes(arquivo.type))) { setErro('Utilize um PDF, PNG ou JPG de até 2 MB.'); return }
    trava.current = true; setSalvando(true); setErro('')
    try {
      let comprovante: Comprovante | null = null
      if (arquivo) {
        const base64 = await new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(',')[1]); r.onerror = reject; r.readAsDataURL(arquivo) })
        comprovante = { nome: arquivo.name, tipo: arquivo.type, base64 }
      }
      if (vendaId && !selecionada) throw new Error('Selecione uma compra em aberto.')
      await registrarPagamento({ clienteId, vendaId: vendaId || null, valor: numero, forma, data: dataEditada ? new Date(data).toISOString() : instanteInicial.toISOString(), observacao, chave, comprovante })
      onSaved()
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível registrar o pagamento.') }
    finally { trava.current = false; setSalvando(false) }
  }
  return <dialog ref={ref} className="fin-dialog" aria-labelledby="payment-title" onCancel={e => { e.preventDefault(); if (!salvando) onClose() }}>
    <form onSubmit={salvar}><header><div><span className="fin-eyebrow">REGISTRAR BAIXA</span><h2 id="payment-title">Receber pagamento</h2><p>{nome} • Saldo total {moeda(saldoTotal)}</p></div><button type="button" className="fin-icon" aria-label="Fechar pagamento" disabled={salvando} onClick={onClose}><X size={20} /></button></header>
      <fieldset disabled={salvando} className="fin-form">
      <label>Filtrar por data da compra<input type="date" value={referencia} onChange={e => { const data = e.target.value; setReferencia(data); if (selecionada && data && dia(new Date(selecionada.data_venda)) !== data) { setVendaId(''); setValor('') } }} /></label>
      <label>Destino do pagamento<select aria-label="Destino do pagamento" value={vendaId || (referencia ? '__selecionar' : '')} onChange={e => { const id = e.target.value; setVendaId(id); setValor((abertas.find(v => v.id === id)?.saldo ?? saldoTotal).toFixed(2)); setErro('') }}>
        {!referencia && <option value="">Saldo geral do cliente — {moeda(saldoTotal)}</option>}
        {referencia && <option value="__selecionar" disabled>Selecione uma compra desta data</option>}
        {opcoes.map(v => <option key={v.id} value={v.id}>Pedido #{v.numero} • {dataCurta(v.data_venda)} • {moeda(v.saldo)}</option>)}
      </select></label>
      {referencia && !opcoes.length && <p role="status">Nenhuma compra em aberto nesta data.</p>}
      <p className="fin-notice">{selecionada ? `Saldo do pedido #${selecionada.numero}: ${moeda(selecionada.saldo)}. Se o pagamento superar esse saldo, a baixa seguirá os pedidos mais antigos do cliente (FIFO).` : referencia ? 'Escolha um pedido para direcionar o abatimento.' : 'O saldo geral é abatido pelos pedidos mais antigos (FIFO).'} Registre somente valores já recebidos.</p>
      <label>Valor pago (R$)<input required type="number" step="0.01" min="0.01" max={saldoTotal} value={valor} onChange={e => setValor(e.target.value)} /></label>
      <p role="status">Saldo remanescente do cliente: <strong>{moeda(Math.max(0, saldoTotal - (Number(valor) || 0)))}</strong></p>
      {!!distribuicao.length && <div className="fin-notice" aria-live="polite"><strong>Previsão da baixa</strong><ul>{distribuicao.map(({ venda, valor }) => <li key={venda.id}>Pedido #{venda.numero} · {dataCurta(venda.data_venda)} · {moeda(valor)}</li>)}</ul></div>}
      {selecionada && <button type="button" onClick={() => { setReferencia(''); setVendaId(''); setValor(saldoTotal.toFixed(2)); setErro('') }}>Quitar saldo total do cliente ({moeda(saldoTotal)})</button>}
      <label>Forma de pagamento<select aria-label="Forma de pagamento" value={forma} onChange={e => setForma(e.target.value)}>{Object.entries(formas).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label>Data e hora da transação<input type="datetime-local" step="1" required value={data} onChange={e => { setData(e.target.value); setDataEditada(true) }} /></label>
      <label>Observações<textarea maxLength={2000} value={observacao} onChange={e => setObservacao(e.target.value)} rows={3} /></label>
      <label>Comprovante (opcional)<input type="file" accept="application/pdf,image/png,image/jpeg" onChange={e => setArquivo(e.target.files?.[0] ?? null)} /><small>PDF, PNG ou JPG, até 2 MB.</small></label></fieldset>
      {erro && <p className="fin-error" role="alert">{erro}</p>}
      <footer><button type="button" disabled={salvando} onClick={onClose}>Cancelar</button><button className="fin-primary" disabled={salvando || (!!referencia && !selecionada)} type="submit">{salvando ? 'Registrando…' : 'Confirmar recebimento'}</button></footer>
    </form>
  </dialog>
}

