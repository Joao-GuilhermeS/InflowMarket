import { supabase } from '../lib/supabase'
import { offlineDb } from '../offline/database'
import { inicioAnterior, intervaloValido, type DashboardExecutivo, type Intervalo, type DashboardCacheMetadata } from '../features/dashboard/calculations'

export interface DashboardLeitura extends DashboardCacheMetadata {
  dados: DashboardExecutivo
  cache: boolean
  atualizadoEm: string
}

export async function carregarDashboard(tenantId: string | null, intervalo: Intervalo, signal: AbortSignal, userId: string): Promise<DashboardLeitura> {
  if (!intervaloValido(intervalo) || !userId) throw new Error('Intervalo ou usuário inválido.')
  const scope = JSON.stringify([userId, tenantId, intervalo.inicio, intervalo.fim])
  const dadosValidos = (dados: DashboardExecutivo) =>
    Array.isArray(dados.serieVendas) && Array.isArray(dados.serieFinanceira) &&
    Array.isArray(dados.formasPagamento) && Array.isArray(dados.recebimentos)
  async function lerCache(): Promise<DashboardLeitura | null> {
    const snapshot = await offlineDb.dashboards.get(scope)
    if (!snapshot) return null
    if (!dadosValidos(snapshot.dados)) throw new Error('O cache do dashboard não contém o relatório financeiro. Conecte-se à internet para atualizar os dados.')
    return { dados: snapshot.dados, cache: true, source: 'cache', updatedAt: snapshot.updatedAt, atualizadoEm: snapshot.updatedAt }
  }
  if (!navigator.onLine) {
    const local = await lerCache()
    if (local) return local
    throw new Error('Sem conexão e sem dados em cache para este período.')
  }
  const [leituraBase, leituraFinanceira] = await Promise.all([
    supabase.rpc('dashboard_executivo', {
      p_tenant: tenantId, p_inicio: intervalo.inicio, p_fim: intervalo.fim, p_anterior: inicioAnterior(intervalo),
    }).abortSignal(signal),
    supabase.rpc('dashboard_financeiro_periodo', {
      p_tenant: tenantId, p_inicio: intervalo.inicio, p_fim: intervalo.fim,
    }).abortSignal(signal),
  ])
  if (signal.aborted) throw new Error('Consulta cancelada.')
  if (leituraBase.error || leituraFinanceira.error) {
    const falhaRede = [leituraBase,leituraFinanceira].some(r=>r.error && (r.status === 0 || r.status >= 500))
    if (falhaRede) {
      const local = await lerCache()
      if (local) return local
    }
    throw new Error(leituraBase.error?.message ?? leituraFinanceira.error?.message ?? 'Falha ao carregar o dashboard.')
  }
  const dadosBase = leituraBase.data as Omit<DashboardExecutivo, 'serieFinanceira' | 'recebimentos'>
  const dadosFinanceiros = leituraFinanceira.data as Pick<DashboardExecutivo, 'serieFinanceira' | 'formasPagamento' | 'recebidoPeriodo' | 'recebimentos'>
  const dados: DashboardExecutivo = { ...dadosBase, ...dadosFinanceiros }
  if (!dados || !dadosValidos(dados)) throw new Error('Resposta inválida do dashboard financeiro.')
  const atualizadoEm = dados.atualizadoEm
  try { await offlineDb.dashboards.put({ scope, dados, updatedAt: atualizadoEm }) } catch { /* A consulta online continua disponível. */ }
  return { dados, cache: false, source: 'network', updatedAt: atualizadoEm, atualizadoEm }
}
