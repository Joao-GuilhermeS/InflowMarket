import type { DashboardExecutivo } from './calculations'

export interface SalesChartPoint {
  dia: string
  fim: string
  vendas: number
  entradas: number
  lucro: number
}

export function prepararSerie(serie: DashboardExecutivo['serieFinanceira'], largura: number, ocultarZeros: boolean): SalesChartPoint[] {
  const base = serie
  const visiveis = ocultarZeros && base.length > 3
    ? base.filter(p => p.vendas !== 0 || p.entradas !== 0 || p.lucro !== 0)
    : base
  const pontos = visiveis.length ? visiveis : base.slice(0, 1)
  const limite = largura < 550 ? 6 : 12
  const passo = Math.max(1, Math.ceil(pontos.length / limite))
  const grupos: SalesChartPoint[] = []
  for (let i = 0; i < pontos.length; i += passo) {
    const grupo = pontos.slice(i, i + passo)
    grupos.push({
      dia: grupo[0].dia, fim: grupo[grupo.length - 1].dia,
      vendas: grupo.reduce((s, p) => s + Number(p.vendas), 0),
      entradas: grupo.reduce((s, p) => s + Number(p.entradas), 0),
      lucro: grupo.reduce((s, p) => s + Number(p.lucro), 0),
    })
  }
  return grupos
}

export function geometriaColunas(largura: number, quantidade: number) {
  const esquerda = 64
  const direita = largura - 12
  const espaco = Math.max(1, direita - esquerda)
  const passo = quantidade <= 3 ? Math.min(76, espaco / Math.max(1, quantidade)) : espaco / Math.max(1, quantidade)
  const inicio = esquerda + (espaco - passo * quantidade) / 2
  const frente = Math.max(3, Math.min(36, passo * 0.55))
  return { esquerda, direita, frente, centros: Array.from({length:quantidade}, (_, i) => inicio + passo * (i + 0.5)) }
}

export function rotuloRecorte(dia: string, fim = dia) {
  const formatar = (d: string) => d.slice(5).split('-').reverse().join('/')
  return dia === fim ? formatar(dia) : formatar(dia)+' – '+formatar(fim)
}
