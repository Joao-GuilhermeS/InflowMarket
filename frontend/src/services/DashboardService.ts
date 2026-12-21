import { supabase } from '../lib/supabase'
import { inicioAnterior, intervaloValido, type DashboardExecutivo, type Intervalo } from '../features/dashboard/calculations'

export async function carregarDashboard(tenantId: string | null, intervalo: Intervalo, signal: AbortSignal): Promise<DashboardExecutivo> {
  if (!intervaloValido(intervalo)) throw new Error('Intervalo inválido.')
  const { data, error } = await supabase.rpc('dashboard_executivo', {
    p_tenant: tenantId, p_inicio: intervalo.inicio, p_fim: intervalo.fim, p_anterior: inicioAnterior(intervalo),
  }).abortSignal(signal)
  if (error) throw new Error(error.message)
  return data as DashboardExecutivo
}
