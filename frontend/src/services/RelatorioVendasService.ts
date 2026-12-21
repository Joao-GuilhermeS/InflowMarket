import { supabase } from '../lib/supabase'
import { diaSeguinte, inicioDoDia } from '../features/relatorio-diario/model'
import type { VendaRelatorio } from '../features/relatorio-diario/model'

export async function listarVendasRelatorio(
  tenantId: string | null, inicio: string, fim: string, signal: AbortSignal,
): Promise<VendaRelatorio[]> {
  const vendas: VendaRelatorio[] = []
  const de = inicioDoDia(inicio)
  const ate = inicioDoDia(diaSeguinte(fim))
  for (let pagina = 0; ; pagina += 500) {
    let consulta = supabase.from('venda')
      .select('id,numero,data_venda,valor_total,cliente(nome),tenant(nome),romaneio!inner(id),item_venda(id,quantidade,preco_unitario,valor_total,produto(nome,unidade))')
      .gte('data_venda', de).lt('data_venda', ate).neq('status', 'CANCELADA')
      .order('data_venda').order('id')
      .order('id', { referencedTable: 'item_venda' })
      .range(pagina, pagina + 499).abortSignal(signal)
    if (tenantId) consulta = consulta.eq('tenant_id', tenantId)
    const { data, error } = await consulta
    if (error) throw new Error(error.message)
    const lote = (data ?? []) as unknown as VendaRelatorio[]
    vendas.push(...lote)
    if (lote.length < 500) return vendas
  }
}
