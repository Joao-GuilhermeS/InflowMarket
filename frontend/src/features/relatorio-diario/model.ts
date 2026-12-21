const fuso = 'America/Sao_Paulo'
const calendario = new Intl.DateTimeFormat('sv-SE', { timeZone: fuso })
const alfabeto = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true })

export const diaDaVenda = (data: Date | string = new Date()) =>
  calendario.format(typeof data === 'string' ? new Date(data) : data)

export function dataValida(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor) || valor < '1000-01-01' || valor > '9998-12-31') return false
  const data = new Date(`${valor}T12:00:00Z`)
  return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === valor
}

// Primeiro instante do dia local, inclusive em datas com mudança de horário de verão.
export function inicioDoDia(dia: string): string {
  if (!dataValida(dia)) throw new Error('Data inválida.')
  const base = Date.parse(`${dia}T00:00:00Z`)
  let antes = base - 36 * 3600000
  let depois = base + 36 * 3600000
  while (depois - antes > 1) {
    const meio = Math.floor((antes + depois) / 2)
    if (diaDaVenda(new Date(meio)) < dia) antes = meio
    else depois = meio
  }
  return new Date(depois).toISOString()
}

export function diaSeguinte(dia: string): string {
  if (!dataValida(dia)) throw new Error('Data inválida.')
  const data = new Date(`${dia}T12:00:00Z`)
  data.setUTCDate(data.getUTCDate() + 1)
  return data.toISOString().slice(0, 10)
}

export interface ItemRelatorio {
  id: string
  quantidade: number
  preco_unitario: number
  valor_total: number
  produto: { nome: string; unidade: string } | null
}

export interface VendaRelatorio {
  id: string
  numero: number
  data_venda: string
  valor_total: number
  cliente: { nome: string } | null
  tenant?: { nome: string } | null
  item_venda: ItemRelatorio[]
}

export function agruparVendas(vendas: VendaRelatorio[]) {
  const grupos = new Map<string, VendaRelatorio[]>()
  for (const venda of vendas) {
    const dia = diaDaVenda(venda.data_venda)
    const grupo = grupos.get(dia) ?? []
    grupo.push(venda)
    grupos.set(dia, grupo)
  }
  return [...grupos.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([dia, pedidos]) => ({
    dia,
    pedidos: pedidos.sort((a, b) =>
      alfabeto.compare(a.cliente?.nome ?? 'Cliente indisponível', b.cliente?.nome ?? 'Cliente indisponível') ||
      a.numero - b.numero || a.id.localeCompare(b.id)),
    total: pedidos.reduce((soma, p) => soma + Math.round(Number(p.valor_total) * 100), 0) / 100,
  }))
}
