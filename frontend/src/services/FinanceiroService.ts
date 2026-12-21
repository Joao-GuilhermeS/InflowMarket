import { supabase } from '../lib/supabase'
import type { Financeiro, VendaFinanceira, ClienteFinanceiro, PagamentoFinanceiro, Aplicacao, Devolucao } from '../features/financeiro/model'

// Read every page; financial totals must never silently stop at the API row limit.
async function ler<T>(tabela: string, campos: string, tenantId?: string): Promise<T[]> {
  const resultado: T[] = []
  for (let pagina = 0; ; pagina++) {
    let consulta = supabase.from(tabela).select(campos).order('id').range(pagina * 500, pagina * 500 + 499)
    if (tenantId) consulta = consulta.eq('tenant_id', tenantId)
    const { data, error } = await consulta
    if (error) throw new Error(`Não foi possível carregar ${tabela}: ${error.message}`)
    resultado.push(...(data as unknown as T[]))
    if (data.length < 500) return resultado
  }
}
export async function carregarFinanceiro(tenantId: string): Promise<Financeiro> {
  const [clientes, vendas, pagamentos, aplicacoes, devolucoes, itens, produtos] = await Promise.all([
    ler<ClienteFinanceiro>('cliente', 'id,nome,cpf_cnpj,telefone', tenantId),
    ler<VendaFinanceira>('venda', 'id,cliente_id,numero,data_venda,data_vencimento,valor_total,valor_pago,saldo,status,tipo_venda,forma_pagamento', tenantId),
    ler<PagamentoFinanceiro>('pagamento', 'id,cliente_id,valor,data,forma_pagamento,status,observacao,venda_referencia_id', tenantId),
    ler<Aplicacao>('pagamento_aplicacao', 'id,pagamento_id,venda_id,valor_aplicado'),
    ler<Devolucao>('devolucao', '*', tenantId),
    ler<{ id: string; venda_id: string; produto_id: string; quantidade: number }>('item_venda', 'id,venda_id,produto_id,quantidade'),
    ler<{ id: string; nome: string }>('produto', 'id,nome', tenantId),
  ])
  const nomes = new Map(produtos.map(p => [p.id, p.nome]))
  // The original finalizar_venda recorded cash receipts without an application.
  // Its generated observation is the explicit order reference; do not guess by amount/date.
  for (const p of pagamentos) {
    if (aplicacoes.some(a => a.pagamento_id === p.id)) continue
    const numero = /^Pagamento referente à venda (\d+)$/.exec(p.observacao ?? '')?.[1]
    const venda = numero && vendas.find(v => String(v.numero) === numero && v.cliente_id === p.cliente_id && v.tipo_venda === 'AVISTA' && Number(v.valor_total) === Number(p.valor))
    if (venda) aplicacoes.push({ id: `legado-${p.id}`, pagamento_id: p.id, venda_id: venda.id, valor_aplicado: Number(p.valor) })
  }
  return { clientes, pagamentos, aplicacoes: aplicacoes.filter(a => pagamentos.some(p => p.id === a.pagamento_id)), devolucoes, vendas: vendas.map(v => ({ ...v, valor_total: Number(v.valor_total), valor_pago: Number(v.valor_pago), saldo: Number(v.saldo), itens: itens.filter(i => i.venda_id === v.id).map(i => ({ nome: nomes.get(i.produto_id) ?? 'Produto indisponível', quantidade: Number(i.quantidade) })) })) }
}
export interface Comprovante { nome: string; tipo: string; base64: string }
export interface RegistrarPagamento { clienteId: string; vendaId: string | null; valor: number; forma: string; data: string; observacao: string; chave: string; comprovante: Comprovante | null }
export async function registrarPagamento(input: RegistrarPagamento) {
  const { error } = await supabase.rpc('registrar_pagamento_financeiro', { p_cliente_id: input.clienteId, p_venda_id: input.vendaId, p_valor: input.valor, p_forma: input.forma, p_data: input.data, p_observacao: input.observacao, p_chave: input.chave, p_comprovante: input.comprovante })
  if (error) throw new Error(error.code === 'PGRST202' ? 'A operação de baixa ainda não está instalada. Aplique a migração contas_receber no Supabase.' : error.message)
}
export async function baixarComprovante(id: string) {
  const { data, error } = await supabase.from('pagamento').select('comprovante').eq('id', id).single()
  if (error) throw new Error(error.message)
  const arquivo = data.comprovante as Comprovante | null
  if (!arquivo) throw new Error('Este pagamento não possui comprovante anexado.')
  const bytes = Uint8Array.from(atob(arquivo.base64), c => c.charCodeAt(0))
  const url = URL.createObjectURL(new Blob([bytes], { type: arquivo.tipo }))
  const a = document.createElement('a'); a.href = url; a.download = arquivo.nome; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
