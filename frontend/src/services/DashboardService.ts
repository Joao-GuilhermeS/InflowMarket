import { supabase } from '../lib/supabase'
import { offlineDb } from '../offline/database'
import { inicioAnterior, intervaloValido, type DashboardExecutivo, type Intervalo } from '../features/dashboard/calculations'

export interface DashboardLeitura {
  dados: DashboardExecutivo
  cache: boolean
  atualizadoEm: string
}

export async function carregarDashboard(tenantId: string | null, intervalo: Intervalo, signal: AbortSignal, userId: string): Promise<DashboardLeitura> {
  if (!intervaloValido(intervalo) || !userId) throw new Error('Intervalo ou usuário inválido.')
  const scope = JSON.stringify([userId, tenantId, intervalo.inicio, intervalo.fim])
  async function lerCache(): Promise<DashboardLeitura | null> {
    try {
      const snapshot = await offlineDb.dashboards.get(scope)
      return snapshot ? { dados: snapshot.dados, cache: true, atualizadoEm: snapshot.updatedAt } : null
    } catch { return null }
  }
  if (!navigator.onLine) {
    const local = await lerCache()
    if (local) return local
    throw new Error('Sem conexão e sem dados em cache para este período.')
  }
  const { data, error, status } = await supabase.rpc('dashboard_executivo', {
    p_tenant: tenantId, p_inicio: intervalo.inicio, p_fim: intervalo.fim, p_anterior: inicioAnterior(intervalo),
  }).abortSignal(signal)
  if (signal.aborted) throw new Error('Consulta cancelada.')
  if (error) {
    if (status === 0 || status >= 500) {
      const local = await lerCache()
      if (local) return local
    }
    throw new Error(error.message)
  }
  const dados = data as DashboardExecutivo
  if (!dados || !Array.isArray(dados.serieVendas)) throw new Error('Resposta inválida do dashboard.')
  const atualizadoEm = dados.atualizadoEm
  try { await offlineDb.dashboards.put({ scope, dados, updatedAt: atualizadoEm }) } catch { /* A consulta online continua disponível. */ }
  return { dados, cache: false, atualizadoEm }
}
