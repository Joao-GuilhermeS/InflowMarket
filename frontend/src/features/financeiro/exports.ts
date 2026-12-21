import type { Evento } from './model'
import { dataHora, moeda, rastreioBaixa } from './model.ts'
import { categoriaEvento, valorMovimentacao } from './statement.ts'

const colunas = ['Data/hora', 'Operação', 'Pedido', 'Origem', 'Forma', 'Crédito (+)', 'Débito (−)', 'Saldo devedor']
const linha = (e: Evento) => [dataHora(e.data), e.descricao, rastreioBaixa(e) || e.pedido, categoriaEvento(e).rotulo, e.forma,
  e.valor < 0 ? (-e.valor).toFixed(2).replace('.', ',') : '', e.valor > 0 ? e.valor.toFixed(2).replace('.', ',') : '', e.saldo.toFixed(2).replace('.', ',')]
export function gerarCSV(eventos: Evento[]) {
  const escapar = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? "'" : '') + v.replaceAll('"', '""')}"`
  return '\uFEFF' + [colunas, ...eventos.map(linha)].map(l => l.map(escapar).join(';')).join('\r\n')
}
export function exportarCSV(eventos: Evento[]) {
  const url = URL.createObjectURL(new Blob([gerarCSV(eventos)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = 'inflow-extrato.csv'; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

interface Resumo { anterior: number; creditos: number; debitos: number; final: number }
export function imprimirExtrato(titulo: string, periodo: string, eventos: Evento[], resumo?: Resumo) {
  const janela = window.open('', '_blank', 'width=1050,height=800')
  if (!janela) throw new Error('Permita pop-ups para imprimir o extrato.')
  const doc = janela.document
  doc.title = titulo
  doc.documentElement.lang = 'pt-BR'
  const estilo = doc.createElement('style')
  estilo.textContent = `
    *{box-sizing:border-box}body{font:12px/1.5 Arial,sans-serif;color:#0f172a;background:#fff;margin:0;padding:28px}
    header{display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #0284c7;padding-bottom:18px;margin-bottom:22px}
    header p{color:#475569;margin:4px 0}h1{font-size:22px;color:#0f2c59;margin:5px 0}h2{font-size:14px}.brand{font-weight:bold;color:#0369a1;letter-spacing:1px}
    .metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:20px 0}.metric{border:1px solid #cbd5e1;border-radius:6px;padding:12px}.metric span{display:block;color:#475569;font-size:11px}.metric strong{display:block;font-size:16px;margin-top:5px}
    table{width:100%;border-collapse:collapse;table-layout:fixed}thead{display:table-header-group}th{background:#f0f9ff;color:#0f2c59;font-size:10px}td,th{text-align:left;padding:10px 7px;border-bottom:1px solid #cbd5e1;overflow-wrap:anywhere;vertical-align:top}tr{break-inside:avoid}th:first-child{width:18%}th:nth-child(2){width:28%}.num{text-align:right;font-variant-numeric:tabular-nums}.credit{color:#0f766e}.note{font-size:11px;color:#475569;margin:18px 0}.print-actions{display:flex;gap:10px;margin-bottom:20px}.print-actions button{padding:10px 16px;cursor:pointer;background:#0f2c59;color:white;border:0;border-radius:6px}footer{border-top:1px solid #cbd5e1;padding-top:12px;margin-top:24px;color:#475569;font-size:10px}
    @page{size:A5 portrait;margin:8mm}@media print{body{padding:0;font-size:10.5px;line-height:1.4}header{flex-direction:column;gap:5px;padding-bottom:10px;margin-bottom:12px}header p{margin:2px 0;font-size:9px}h1{font-size:16px}.brand{font-size:10px}.metrics{grid-template-columns:repeat(2,1fr);gap:8px;margin:12px 0}.metric{padding:8px}.metric span{font-size:9px}.metric strong{font-size:13px}td,th{padding:7px 4px;font-size:9px}th:first-child{width:20%}th:nth-child(2){width:26%}.note{font-size:9px;margin:12px 0}footer{font-size:8px;margin-top:16px;padding-top:8px}.print-actions{display:none}.metrics{break-inside:avoid}header{break-inside:avoid}th{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
  `
  doc.head.append(estilo)
  function el(tag: string, text: string, className?: string) {
    const node = doc.createElement(tag)
    node.textContent = text
    if (className) node.className = className
    return node
  }
  const acoes = el('div', '', 'print-actions')
  const imprimir = el('button', 'Imprimir / Salvar PDF')
  imprimir.onclick = () => janela.print()
  acoes.append(imprimir)
  const header = doc.createElement('header')
  const identidade = doc.createElement('div')
  identidade.append(el('span', 'INFLOW MARKET', 'brand'), el('h1', titulo), el('p', periodo))
  header.append(identidade, el('p', `Emitido em ${dataHora(new Date().toISOString())}`))
  doc.body.append(acoes, header)
  if (resumo) {
    const cards = el('div', '', 'metrics')
    for (const [rotulo, valor] of [['Saldo anterior', resumo.anterior], ['Entradas / créditos', resumo.creditos], ['Saídas / débitos', resumo.debitos], ['Saldo remanescente', resumo.final]] as const) {
      const card = el('div', '', 'metric')
      card.append(el('span', rotulo), el('strong', moeda(valor)))
      cards.append(card)
    }
    doc.body.append(cards)
  }
  doc.body.append(el('p', 'Créditos (+) reduzem o saldo devedor; débitos (−) aumentam. Os saldos incluem movimentações anteriores ou ocultas pelos filtros. Indicadores abrangem todo o período.', 'note'))
  const tabela = doc.createElement('table')
  const head = doc.createElement('thead')
  const tr = doc.createElement('tr')
  for (const valor of ['Data / pedido', 'Descrição', 'Origem / forma', 'Valor', 'Saldo devedor']) tr.append(el('th', valor))
  head.append(tr)
  const body = doc.createElement('tbody')
  for (const e of eventos) {
    const row = doc.createElement('tr')
    const valor = valorMovimentacao(e)
    const cells = [el('td', `${dataHora(e.data)} • ${rastreioBaixa(e) || e.pedido}`), el('td', e.descricao), el('td', `${categoriaEvento(e).rotulo} • ${e.forma}`), el('td', `${valor > 0 ? '+' : valor < 0 ? '−' : ''}${moeda(Math.abs(valor))}`, `num ${valor > 0 ? 'credit' : ''}`), el('td', moeda(e.saldo), 'num')]
    row.append(...cells); body.append(row)
  }
  tabela.append(head, body)
  doc.body.append(tabela, el('footer', `${eventos.length} movimentações • Documento interno para conferência, sem valor fiscal.`))
  janela.focus()
  janela.print()
}
