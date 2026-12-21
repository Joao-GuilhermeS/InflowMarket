import { supabase } from '../lib/supabase'

export async function carregarDevolvidos(vendaId: string): Promise<Record<string, number>> {
  const devolvidos: Record<string, number> = {}
  for (let inicio = 0; ; inicio += 500) {
    const { data, error } = await supabase.from('item_devolucao')
      .select('id,item_venda_id,quantidade,devolucao!inner(venda_id,status)')
      .eq('devolucao.venda_id', vendaId).eq('devolucao.status', 'REGISTRADA')
      .order('id').range(inicio, inicio + 499)
    if (error) throw new Error(error.message)
    for (const item of data) devolvidos[item.item_venda_id] = (devolvidos[item.item_venda_id] ?? 0) + Number(item.quantidade)
    if (data.length < 500) return devolvidos
  }
}

export async function registrarDevolucao(vendaId: string, data: string, detalhes: {
  observacao: string; estorno_confirmado: boolean; itens: { item_id: string; quantidade: number }[]
}, chave: string) {
  const { error } = await supabase.rpc('registrar_devolucao_venda', {
    p_venda_id: vendaId, p_data: data, p_detalhes: detalhes, p_chave: chave,
  })
  if (error) throw new Error(error.code === 'PGRST202' ? 'Aplique a migração de devoluções antes de registrar.' : error.message)
}
