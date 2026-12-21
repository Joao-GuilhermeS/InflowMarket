import { ArrowDownLeft, ArrowUpRight, Download, ExternalLink, Printer } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Evento } from './model'
import { dataCurta, dia, moeda, rastreioBaixa } from './model'
import { categoriaEvento, valorMovimentacao } from './statement'
import { Vazio } from './shared'
import './statement.css'

interface Props {
  eventos: Evento[]
  onComprovante: (id: string) => void
  onRecibo?: (evento: Evento) => void
  ordem?: 'recente' | 'antiga'
}
const hora = (data: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(data))

export function TransactionList({ eventos, onComprovante, onRecibo, ordem = 'recente' }: Props) {
  if (!eventos.length) return <Vazio />
  const ordenados = [...eventos].sort((a, b) => new Date(a.data).getTime() - new Date(b.data).getTime())
  if (ordem === 'recente') ordenados.reverse()
  const grupos = new Map<string, Evento[]>()
  for (const evento of ordenados) {
    const data = dia(new Date(evento.data))
    grupos.set(data, [...(grupos.get(data) ?? []), evento])
  }
  function acoes(e: Evento) {
    return <div className="statement-row-actions">
      {e.pagamentoId && <button type="button" aria-label={`Baixar comprovante de ${e.pedido}`} onClick={() => onComprovante(e.pagamentoId!)}><Download size={15} /><span>Comprovante</span></button>}
      {e.pagamentoId && onRecibo && <button type="button" aria-label={`Imprimir recibo de ${e.pedido}`} onClick={() => onRecibo(e)}><Printer size={15} /><span>Recibo</span></button>}
      {e.vendaIds?.map((id, index) => <Link key={id} aria-label={`Ver pedido ${e.pedido.split(', ')[index] ?? index + 1}`} to={`/vendas/${id}/romaneio`}><ExternalLink size={15} /><span>Pedido{e.vendaIds!.length > 1 ? ` ${index + 1}` : ''}</span></Link>)}
    </div>
  }
  function valor(e: Evento) {
    const v = valorMovimentacao(e)
    return <strong className={v > 0 ? 'statement-credit' : 'statement-debit'}>{v > 0 ? '+' : v < 0 ? '−' : ''}{moeda(Math.abs(v))}</strong>
  }
  return <div className="statement-groups">{[...grupos].map(([data, grupo]) => <section key={data} className="statement-day" aria-label={`Movimentações de ${dataCurta(data)}`}>
    <h3><span>{data === dia() ? 'Hoje' : dataCurta(data)}</span><small>{grupo.length} movimentaç{grupo.length === 1 ? 'ão' : 'ões'}</small></h3>
    <div className="statement-desktop"><table><thead><tr><th>Horário / pedido</th><th>Descrição da operação</th><th>Origem</th><th className="statement-number">Valor</th><th className="statement-number">Saldo devedor</th><th>Ações</th></tr></thead><tbody>{grupo.map(e => <tr key={e.id} className="statement-row">
      <td><strong>{hora(e.data)}</strong><small>{e.pedido}</small></td>
      <td><div className="statement-description"><span className={`statement-direction ${e.valor < 0 ? 'statement-direction-credit' : ''}`} aria-hidden="true">{e.valor < 0 ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}</span><span><strong>{e.descricao}</strong><small>{e.forma === '—' ? 'Registro de operação' : `Recebimento via ${e.forma}`}</small>{e.pagamentoId && <small>{rastreioBaixa(e)}</small>}</span></div></td>
      <td><span className={`statement-category statement-category-${categoriaEvento(e).tipo}`}>{categoriaEvento(e).rotulo}</span></td><td className="statement-number">{valor(e)}</td><td className="statement-number"><strong>{moeda(e.saldo)}</strong></td><td>{acoes(e)}</td>
    </tr>)}</tbody></table></div>
    <div className="statement-mobile">{grupo.map(e => <details key={e.id}><summary><span><strong>{e.descricao}</strong><small>{hora(e.data)} • {e.pedido}</small></span>{valor(e)}</summary><div><span className={`statement-category statement-category-${categoriaEvento(e).tipo}`}>{categoriaEvento(e).rotulo}</span><p>Forma: {e.forma}</p>{e.pagamentoId && <p>{rastreioBaixa(e)}</p>}<p>Saldo devedor acumulado: <strong>{moeda(e.saldo)}</strong></p>{acoes(e)}</div></details>)}</div>
  </section>)}</div>
}
