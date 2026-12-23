import { dataValida, diaDaVenda, diaSeguinte } from '../relatorio-diario/model.ts'

export type Periodo = 'hoje' | '7d' | '30d' | 'semana' | 'mes' | 'ano' | 'personalizado'
export interface PeriodRange { periodo: Periodo; inicio: string; fim: string }
export type Intervalo = PeriodRange
export interface SalesSeriesPoint { dia: string; total: number }
export interface FinancialSeriesPoint { dia: string; vendas: number; entradas: number; lucro: number }
export interface DashboardReceipt {
  id: string; data: string; valor: number; forma: string; pixDestino: string | null
  observacao: string | null; clienteId: string; cliente: string
  vendaReferenciaId: string | null; vendaReferencia: number | null
  aplicacoes: { vendaId: string; numero: number; valor: number }[]
}
export interface DashboardCacheMetadata { source: 'network' | 'cache'; updatedAt: string }
export interface DashboardSummary {
  faturamento: number; faturamentoAnterior: number; quantidadeVendas: number; quantidadeVendasAnterior: number
  recebidoPeriodo: number; saldoReceber: number; recebiveisVencidos: number; venceHoje: number; proximos7: number
  devedores: number; contasFornecedores: number; comprasPeriodo: number; clientesCadastrados: number; clientesAtivos?: number
  estoque: { ativos: number; zerados: number }
  serieVendas: SalesSeriesPoint[]
  serieFinanceira: FinancialSeriesPoint[]
  formasPagamento: { forma: string; total: number }[]
  recebimentos: DashboardReceipt[]
  movimentacoes: { id: string; tipo: 'venda' | 'entrada' | 'recebimento' | 'pagamento'; data: string; nome: string; valor: number }[]
  atualizadoEm: string
}

export type DashboardExecutivo = DashboardSummary

export function somarDias(dia: string, n: number) {
  const d = new Date(dia + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export function intervaloPadrao(periodo: Exclude<Periodo, 'personalizado'>, hoje = diaDaVenda()): Intervalo {
  const semana = (new Date(hoje + 'T12:00:00Z').getUTCDay() + 6) % 7
  const inicio = periodo === 'hoje' ? hoje : periodo === '7d' ? somarDias(hoje,-6) : periodo === '30d' ? somarDias(hoje,-29) : periodo === 'semana' ? somarDias(hoje, -semana) : periodo === 'mes' ? hoje.slice(0,7)+'-01' : hoje.slice(0,4)+'-01-01'
  return { periodo, inicio, fim: hoje }
}
export function intervaloValido(i: Intervalo) {
  return dataValida(i.inicio) && dataValida(i.fim) && i.inicio <= i.fim
}
export function diasEntre(a: string, b: string) {
  return Math.round((Date.parse(b+'T12:00:00Z') - Date.parse(a+'T12:00:00Z')) / 86400000)
}
export function inicioAnterior(i: Intervalo) {
  return somarDias(i.inicio, -(diasEntre(i.inicio, i.fim)+1))
}
export function variacao(atual: number, anterior: number) {
  return anterior === 0 ? null : (atual-anterior)/anterior*100
}
export function ticket(total: number, quantidade: number) {
  return quantidade ? Math.round(total*100/quantidade)/100 : 0
}
export function agruparSerie(i: Intervalo, serie: DashboardExecutivo['serieVendas']) {
  const dias = diasEntre(i.inicio, i.fim)
  const grupos = new Map(serie.map(p => [p.dia, Number(p.total)]))
  const resultado: { dia: string; total: number }[] = []
  let atual = i.inicio
  while (atual <= i.fim) {
    let chave = atual
    if (dias >= 90) chave = atual.slice(0,7)+'-01'
    if (dias > 730) chave = atual.slice(0,4)+'-'+String(Math.floor((Number(atual.slice(5,7))-1)/3)*3+1).padStart(2,'0')+'-01'
    resultado.push({ dia: chave, total: grupos.get(chave) ?? 0 })
    if (dias <= 30) atual = diaSeguinte(atual)
    else if (dias <= 89) atual = somarDias(atual, 7)
    else {
      const d = new Date(chave+'T12:00:00Z')
      d.setUTCMonth(d.getUTCMonth() + (dias > 730 ? 3 : 1))
      atual = d.toISOString().slice(0,10)
    }
  }
  return resultado
}

export const moeda = (v: number) => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v)
