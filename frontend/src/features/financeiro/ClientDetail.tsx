import { useMemo, useState } from 'react'
import { ArrowLeft, Download, Printer, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { ClienteFinanceiro, Financeiro, VendaFinanceira } from './model'
import { dataCurta, dataHora, dia, extrato, formas, moeda, noPeriodo, somar } from './model'
import { ResumoCards, StatusPrazo, Vazio } from './shared'
import { StatementPanel } from './StatementPanel'
import { exportarCSV, imprimirExtrato } from './exports'

type Aba = 'abertas' | 'pagas' | 'extrato'
export function ClientDetail({ cliente, dados, podeReceber, onPagamento, onComprovante }: { cliente: ClienteFinanceiro; dados: Financeiro; podeReceber: boolean; onPagamento: (venda: VendaFinanceira | null) => void; onComprovante: (id: string) => void }) {
  const [inicio, setInicio] = useState('')
  const [fim, setFim] = useState('')
  const [aba, setAba] = useState<Aba>('abertas')
  const [erro, setErro] = useState('')
  const vendas = dados.vendas.filter(v => v.cliente_id === cliente.id && v.status !== 'CANCELADA')
  const eventos = useMemo(() => extrato(dados, cliente.id), [dados, cliente.id])
  const periodoValido = !inicio || !fim || inicio <= fim
  const eventosFiltrados = eventos.filter(e => periodoValido && noPeriodo(e.data, inicio, fim))
  const pedidos = vendas.filter(v => periodoValido && noPeriodo(v.data_venda, inicio, fim) && (aba === 'abertas' ? v.saldo > 0 : v.saldo === 0 && v.status === 'PAGA'))
  const saldo = somar(vendas.map(v => v.saldo))
  const comprado = somar(eventosFiltrados.filter(e => e.id.startsWith('v-')).map(e => e.valor))
  const pago = somar(dados.pagamentos.filter(p => p.cliente_id === cliente.id && p.status === 'REGISTRADO' && periodoValido && noPeriodo(p.data, inicio, fim)).map(p => Number(p.valor)))
  const saldoFinal = [...eventos].reverse().find(e => !fim || dia(new Date(e.data)) <= fim)?.saldo ?? 0
  function atalho(tipo: string) {
    const hoje = dia(); const d = new Date(`${hoje}T12:00:00-03:00`)
    setFim(tipo === 'todo' ? '' : hoje)
    if (tipo === 'todo') setInicio('')
    else if (tipo === 'mes') setInicio(`${hoje.slice(0, 7)}-01`)
    else if (tipo === 'ano') setInicio(`${hoje.slice(0, 4)}-01-01`)
    else { d.setUTCDate(d.getUTCDate() - (Number(tipo) - 1)); setInicio(dia(d)) }
  }
  function imprimir() { try { imprimirExtrato(`Extrato financeiro • ${cliente.nome}`, `${dataCurta(inicio || null)} a ${dataCurta(fim || null)} • Valores em reais`, eventosFiltrados); setErro('') } catch(e) { setErro((e as Error).message) } }
  function recibo(venda: VendaFinanceira) {
    let saldoPedido = venda.valor_total
    const pagamentos = eventos.filter(e => e.pagamentoId && dados.aplicacoes.some(a => a.pagamento_id === e.pagamentoId && a.venda_id === venda.id)).map(e => {
      const valor = somar(dados.aplicacoes.filter(a => a.pagamento_id === e.pagamentoId && a.venda_id === venda.id).map(a => Number(a.valor_aplicado)))
      saldoPedido = Math.round((saldoPedido - valor) * 100) / 100
      return { ...e, pedido: `#${venda.numero}`, valor: -valor, saldo: saldoPedido, referencia: undefined, baixas: [{ vendaId: venda.id, numero: venda.numero, valor }] }
    })
    try { imprimirExtrato(`Recibo de recebimentos • ${cliente.nome} • Pedido #${venda.numero}`, `Compra: ${dataHora(venda.data_venda)} • Total pago: ${moeda(venda.valor_pago)} • Documento interno, sem valor fiscal`, pagamentos); setErro('') } catch(e) { setErro((e as Error).message) }
  }
  function quitacao(v: VendaFinanceira) {
    const pagamentos = dados.aplicacoes.filter(a => a.venda_id === v.id).map(a => dados.pagamentos.find(p => p.id === a.pagamento_id && p.status === 'REGISTRADO')).filter(p => !!p).sort((a, b) => a.data.localeCompare(b.data))
    return { data: pagamentos.at(-1)?.data ?? null, formas: [...new Set(pagamentos.map(p => formas[p.forma_pagamento] ?? p.forma_pagamento))].join(', ') || 'Não informada' }
  }
  return <>
    <Link to="/financeiro" className="fin-back"><ArrowLeft size={17} /> Voltar ao financeiro</Link>
    <header className="fin-heading"><div><span className="fin-eyebrow">FICHA FINANCEIRA DO CLIENTE</span><h1>{cliente.nome}</h1><p>{cliente.cpf_cnpj || 'Documento não informado'} • {cliente.telefone || 'Telefone não informado'}</p></div><div className="fin-actions">{aba !== 'extrato' && <><button disabled={!periodoValido} onClick={imprimir}><Printer size={16} /> Imprimir / PDF</button><button disabled={!periodoValido} onClick={() => exportarCSV(eventosFiltrados)}><Download size={16} /> CSV</button></>}{podeReceber && saldo > 0 && <button className="fin-primary" onClick={() => onPagamento(null)}><Plus size={16} /> Registrar pagamento</button>}</div></header>
    <div className="fin-client-balance"><StatusPrazo vendas={vendas} /><span>Saldo devedor atual <strong>{moeda(saldo)}</strong></span></div>
    {aba !== 'extrato' && <><section className="fin-panel fin-period" aria-label="Período do extrato"><div className="fin-filters"><label>Data inicial<input type="date" value={inicio} max={fim || undefined} onChange={e => setInicio(e.target.value)} /></label><label>Data final<input type="date" min={inicio || undefined} value={fim} onChange={e => setFim(e.target.value)} /></label></div><div className="fin-shortcuts">{[['7', 'Últimos 7 dias'], ['mes', 'Mês atual'], ['30', 'Últimos 30 dias'], ['ano', 'Ano atual'], ['todo', 'Todo o histórico']].map(([v, l]) => <button key={v} onClick={() => atalho(v)}>{l}</button>)}</div>{!periodoValido && <p role="alert" className="fin-error">A data inicial deve ser anterior à data final.</p>}</section>
    <ResumoCards cards={[{ titulo: 'Comprado no período', valor: comprado, detalhe: 'Pela data de cada compra' }, { titulo: 'Pago no período', valor: pago, detalhe: 'Pela data de cada recebimento' }, { titulo: 'Saldo remanescente', valor: saldoFinal, detalhe: 'Saldo progressivo até a data final' }]} /></>}
    {erro && <p className="fin-error" role="alert">{erro}</p>}
    <section className={aba === 'extrato' ? 'statement-tab-shell' : 'fin-panel'}><div className="fin-tabs" aria-label="Visualização do histórico">{([['abertas', 'Contas em aberto'], ['pagas', 'Pedidos quitados'], ['extrato', 'Extrato completo']] as const).map(([v, l]) => <button key={v} aria-pressed={aba === v} onClick={() => setAba(v)}>{l}</button>)}</div>
    <p className="fin-table-caption">{aba === 'extrato' ? 'Movimentações pela data da transação. O saldo inclui os eventos anteriores ao período.' : 'Pedidos filtrados pela data da compra.'}</p>
    {aba === 'extrato' ? <StatementPanel cliente={cliente.nome} eventos={eventos} inicio={inicio} fim={fim} onPeriodo={(de, ate) => { setInicio(de); setFim(ate) }} onComprovante={onComprovante} /> : !pedidos.length ? <Vazio /> : <>
      <div className="fin-table-wrap"><table><thead><tr><th>Compra / pedido</th><th>Itens comprados</th><th>{aba === 'abertas' ? 'Vencimento' : 'Quitação / forma'}</th><th>Valor original</th><th>Pago</th>{aba === 'abertas' && <th>Saldo</th>}<th>Ações</th></tr></thead><tbody>{pedidos.map(v => <tr key={v.id}><td><strong>#{v.numero}</strong><small>{dataHora(v.data_venda)}</small></td><td>{v.itens.map(i => `${i.quantidade} × ${i.nome}`).join(', ') || 'Sem itens registrados'}</td><td>{aba === 'abertas' ? <>{dataCurta(v.data_vencimento)}<small><StatusPrazo vendas={[v]} /></small></> : <>{dataCurta(quitacao(v).data)}<small>{quitacao(v).formas}</small></>}</td><td>{moeda(v.valor_total)}</td><td>{moeda(v.valor_pago)}</td>{aba === 'abertas' && <td><strong>{moeda(v.saldo)}</strong></td>}<td><PedidoAcoes venda={v} podeReceber={podeReceber} onPagamento={onPagamento} onRecibo={recibo} /></td></tr>)}</tbody></table></div>
      <div className="fin-mobile-cards">{pedidos.map(v => <details key={v.id}><summary><span>Pedido #{v.numero}<small>{dataCurta(v.data_venda)}</small></span><strong>{moeda(aba === 'abertas' ? v.saldo : v.valor_pago)}</strong></summary><div><p>{v.itens.map(i => `${i.quantidade} × ${i.nome}`).join(', ')}</p><p>Valor original: {moeda(v.valor_total)} • Pago: {moeda(v.valor_pago)}</p><p>{aba === 'abertas' ? `Vencimento: ${dataCurta(v.data_vencimento)}` : `Quitação: ${dataCurta(quitacao(v).data)} • ${quitacao(v).formas}`}</p><StatusPrazo vendas={[v]} /><PedidoAcoes venda={v} podeReceber={podeReceber} onPagamento={onPagamento} onRecibo={recibo} /></div></details>)}</div>
    </>}
    </section>
    <p className="fin-footnote">O histórico reflete os registros disponíveis. Cancelamentos legados sem data não compõem o saldo progressivo. Estornos externos são informativos; compare o saldo progressivo com o saldo atual em caso de ajustes anteriores.</p>
  </>
}
function PedidoAcoes({ venda, podeReceber, onPagamento, onRecibo }: { venda: VendaFinanceira; podeReceber: boolean; onPagamento: (venda: VendaFinanceira) => void; onRecibo: (venda: VendaFinanceira) => void }) {
  return <div className="fin-order-actions">{venda.status === 'PAGA' && <button className="fin-text-button" onClick={() => onRecibo(venda)}>Reimprimir recibo</button>}{venda.saldo > 0 && podeReceber && <button className="fin-text-button" onClick={() => onPagamento(venda)}>Receber pagamento</button>}<Link to={`/vendas/${venda.id}/romaneio`} target="_blank" rel="noopener noreferrer">{venda.saldo > 0 ? 'Detalhes' : 'Reimprimir romaneio'}</Link></div>
}

