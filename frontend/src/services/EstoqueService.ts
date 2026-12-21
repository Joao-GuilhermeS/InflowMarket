import { supabase } from '../lib/supabase'

export type PoliticaEstoque = 'PERMITIR' | 'BLOQUEAR'

export async function buscarPoliticaEstoque(tenantId: string): Promise<PoliticaEstoque> {
  const { data, error } = await supabase.from('tenant').select('politica_estoque').eq('id', tenantId).single()
  if (error || !['PERMITIR', 'BLOQUEAR'].includes(data?.politica_estoque)) {
    throw new Error('Não foi possível consultar a política de estoque.')
  }
  return data.politica_estoque as PoliticaEstoque
}

export async function configurarPoliticaEstoque(tenantId: string, politica: PoliticaEstoque) {
  const { error } = await supabase.rpc('configurar_politica_estoque', {
    p_tenant_id: tenantId, p_politica: politica,
  })
  if (error) throw new Error(error.message)
}
