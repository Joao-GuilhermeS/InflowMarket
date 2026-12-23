export interface ClienteFinanceiro { id: string; nome: string; cpf_cnpj: string | null; telefone: string | null }
export interface VendaFinanceira {
  id: string; cliente_id: string; numero: number; data_venda: string; data_vencimento: string | null
  valor_total: number; valor_pago: number; saldo: number; status: string; tipo_venda: string; forma_pagamento: string | null
  itens: { nome: string; quantidade: number }[]
}
export interface PagamentoFinanceiro {
  id: string; cliente_id: string; valor: number; data: string; forma_pagamento: string; status: string; observacao: string | null; venda_referencia_id?: string | null
}
export interface Aplicacao { id: string; pagamento_id: string; venda_id: string; valor_aplicado: number }
export interface Devolucao { id: string; venda_id: string; valor_total: number; data: string; status: string; estorno_externo: boolean; valor_abatido?: number | null; valor_estornado?: number | null }
export interface Financeiro { clientes: ClienteFinanceiro[]; vendas: VendaFinanceira[]; pagamentos: PagamentoFinanceiro[]; aplicacoes: Aplicacao[]; devolucoes: Devolucao[] }
export interface Evento { id: string; clienteId: string; data: string; descricao: string; pedido: string; valor: number; saldo: number; forma: string; pagamentoId?: string; vendaIds?: string[]; referencia?: number; baixas?: { vendaId: string; numero: number; valor: number }[] }
export const rastreioBaixa = (e: Evento) => [e.referencia != null ? `Pedido selecionado #${e.referencia}` : '', ...(e.baixas ?? []).map(b => `Pedido #${b.numero}: ${moeda(b.valor)}`)].filter(Boolean).join(' · ')
export const moeda = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)
export const centavos = (v: number) => Math.round(Number(v) * 100)
export const somar = (valores: number[]) => valores.reduce((s, v) => s + centavos(v), 0) / 100
export function preverBaixa(vendas: VendaFinanceira[], selecionada: VendaFinanceira | undefined, valor: number) {
  let restante = centavos(valor)
  if (!Number.isFinite(restante) || restante <= 0) return []
  const candidatas = selecionada && restante <= centavos(selecionada.saldo) ? [selecionada] : [...vendas].sort((a, b) => Date.parse(a.data_venda) - Date.parse(b.data_venda) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const baixas: { venda: VendaFinanceira; valor: number }[] = []
  for (const venda of candidatas) {
    if (restante <= 0) break
    const aplicado = Math.min(restante, centavos(venda.saldo))
    if (aplicado > 0) baixas.push({ venda, valor: aplicado / 100 })
    restante -= aplicado
  }
  return baixas
}
export const dia = (data = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(data)
export const dataCurta = (v: string | null) => v ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' }).format(new Date(v.length === 10 ? `${v}T12:00:00-03:00` : v)) : '—'
export const dataHora = (v: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(v))
export const formas: Record<string, string> = { PIX: 'Pix', DINHEIRO: 'Dinheiro', CARTAO: 'Cartão', CHEQUE: 'Cheque', TRANSFERENCIA: 'Transferência' }
export const normalizar = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export function noPeriodo(data: string, inicio: string, fim: string) { const d = dia(new Date(data)); return (!inicio || d >= inicio) && (!fim || d <= fim) }
export function prazo(vendas: VendaFinanceira[], hoje = dia()) {
  const abertas = vendas.filter(v => v.status !== 'CANCELADA' && centavos(v.saldo) > 0)
  const vencimento = abertas.map(v => v.data_vencimento).filter((v): v is string => !!v).sort()[0]
  if (!abertas.length) return { tipo: 'quitado', texto: 'Sem pendências' }
  if (!vencimento) return { tipo: 'dia', texto: 'Em dia • sem prazo' }
  const dias = Math.round((Date.parse(`${vencimento}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86400000)
  if (dias < 0) return { tipo: 'atraso', texto: `Em atraso • ${-dias} dia${dias === -1 ? '' : 's'}` }
  if (dias === 0) return { tipo: 'hoje', texto: 'Vence hoje' }
  if (dias <= 7) return { tipo: 'breve', texto: `Vence em ${dias} dias` }
  return { tipo: 'dia', texto: 'Em dia' }
}
export function extrato(dados: Financeiro, clienteId: string): Evento[] {
  const vendas = dados.vendas.filter(v => v.cliente_id === clienteId)
  const eventos: Omit<Evento, 'saldo'>[] = []
  for (const v of vendas) {
    // Canceled orders are excluded: the legacy schema has no cancellation timestamp.
    if (v.status === 'CANCELADA') continue
    eventos.push({ id: `v-${v.id}`, clienteId, data: v.data_venda, descricao: v.tipo_venda === 'PRAZO' ? 'Compra a prazo' : 'Compra à vista', pedido: `#${v.numero}`, valor: Number(v.valor_total), forma: '—', vendaIds: [v.id] })
  }
  for (const p of dados.pagamentos.filter(p => p.cliente_id === clienteId && p.status === 'REGISTRADO')) {
    const aplicacoes = dados.aplicacoes.filter(a => a.pagamento_id === p.id)
    const pedidos = aplicacoes.map(a => vendas.find(v => v.id === a.venda_id)).filter((v): v is VendaFinanceira => !!v)
    const quitou = aplicacoes.some(a => {
      const v = vendas.find(v => v.id === a.venda_id)
      const pagoAteAqui = somar(dados.aplicacoes.filter(b => b.venda_id === a.venda_id && dados.pagamentos.some(q => q.id === b.pagamento_id && q.status === 'REGISTRADO' && (Date.parse(q.data) < Date.parse(p.data) || (Date.parse(q.data) === Date.parse(p.data) && q.id <= p.id)))).map(b => Number(b.valor_aplicado)))
      return !!v && centavos(pagoAteAqui) >= centavos(v.valor_total)
    })
    eventos.push({ id: `p-${p.id}`, clienteId, data: p.data, descricao: quitou ? 'Quitação de pedido' : 'Pagamento parcial', pedido: pedidos.map(v => `#${v.numero}`).join(', ') || 'Saldo geral', valor: -Number(p.valor), forma: formas[p.forma_pagamento] ?? p.forma_pagamento, pagamentoId: p.id, vendaIds: pedidos.map(v => v.id), referencia: vendas.find(v => v.id === p.venda_referencia_id)?.numero, baixas: aplicacoes.flatMap(a => { const v = vendas.find(v => v.id === a.venda_id); return v ? [{ vendaId: v.id, numero: v.numero, valor: Number(a.valor_aplicado) }] : [] }) })
  }
  for (const d of dados.devolucoes.filter(d => d.status === 'REGISTRADA' && vendas.some(v => v.id === d.venda_id && v.status !== 'CANCELADA'))) {
    // External refunds return money already received and do not reduce debt again.
    const abatimento = d.valor_abatido != null ? Number(d.valor_abatido) : d.estorno_externo ? 0 : Number(d.valor_total)
    const estorno = d.valor_estornado != null ? Number(d.valor_estornado) : d.estorno_externo ? Number(d.valor_total) : 0
    eventos.push({ id: `d-${d.id}`, clienteId, data: d.data, descricao: `Devolução${estorno > 0 ? ` • Estorno externo ${moeda(estorno)}` : ' abatida do saldo'}`, pedido: `#${vendas.find(v => v.id === d.venda_id)?.numero}`, valor: -abatimento, forma: '—', vendaIds: [d.venda_id] })
  }
  let saldo = 0
  return eventos.sort((a, b) => Date.parse(a.data) - Date.parse(b.data) || (a.id.startsWith('v-') ? 0 : a.pagamentoId ? 1 : 2) - (b.id.startsWith('v-') ? 0 : b.pagamentoId ? 1 : 2) || a.id.localeCompare(b.id)).map(e => { saldo += centavos(e.valor); return { ...e, saldo: saldo / 100 } })
}
