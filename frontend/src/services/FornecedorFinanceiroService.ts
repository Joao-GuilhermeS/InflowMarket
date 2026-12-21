import { supabase } from '../lib/supabase'

export const tiposPagamento = {
  DINHEIRO: 'Dinheiro',
  PIX: 'PIX',
  FRETE: 'Frete',
  TRANSFERENCIA: 'Transferência',
  BOLETO: 'Boleto',
  OUTRO: 'Outro',
} as const
export type TipoPagamentoFornecedor = keyof typeof tiposPagamento

export interface ContaFornecedor {
  entrada_id: string
  tenant_id: string
  fornecedor_id: string
  fornecedor_nome: string
  data: string
  observacao: string | null
  valor_total: number
  valor_pago: number
  saldo: number
}

export interface PagamentoFornecedor {
  id: string
  entrada_id: string
  data: string
  tipo: TipoPagamentoFornecedor
  valor: number
  observacao: string | null
  estornado_em: string | null
  motivo_estorno: string | null
}

export interface ItemContaFornecedor {
  id: string
  quantidade: number
  custo_unitario: number
  valor_total: number
  produto: { nome: string; unidade: string } | null
}

export interface ConsultaContasFornecedor {
  contas: ContaFornecedor[]
  total: number
  pagina: number
  totais: Pick<ContaFornecedor, 'valor_total' | 'valor_pago' | 'saldo'>
}

export async function consultarContasFornecedores(filtros: {
  fornecedor: string; busca: string; situacao: string; pagina: number
}): Promise<ConsultaContasFornecedor> {
  const { data, error } = await supabase.rpc('consultar_contas_fornecedores', {
    p_fornecedor: filtros.fornecedor || null, p_busca: filtros.busca, p_situacao: filtros.situacao,
    p_pagina: filtros.pagina, p_tamanho: 10,
  })
  if (error) throw new Error(error.message)
  return data as ConsultaContasFornecedor
}

export async function obterContaFornecedor(entradaId: string): Promise<ContaFornecedor> {
  const { data, error } = await supabase.from('contas_fornecedores').select('*')
    .eq('entrada_id', entradaId).single()
  if (error) throw new Error(error.message)
  return data as ContaFornecedor
}

async function listarPaginas(buscar: (inicio: number, fim: number) => PromiseLike<{
  data: unknown[] | null; error: { message: string } | null
}>) {
  const registros: unknown[] = []
  for (let inicio = 0; ; inicio += 500) {
    const { data, error } = await buscar(inicio, inicio + 499)
    if (error) throw new Error(error.message)
    const lote = data ?? []
    registros.push(...lote)
    if (lote.length < 500) return registros
  }
}

export async function detalharContaFornecedor(entradaId: string) {
  const [pagamentos, itens] = await Promise.all([
    listarPaginas((inicio, fim) => supabase.from('pagamento_fornecedor')
      .select('id,entrada_id,data,tipo,valor,observacao,estornado_em,motivo_estorno')
      .eq('entrada_id', entradaId).order('data').order('criado_em').order('id').range(inicio, fim)),
    listarPaginas((inicio, fim) => supabase.from('item_entrada')
      .select('id,quantidade,custo_unitario,valor_total,produto(nome,unidade)')
      .eq('entrada_id', entradaId).order('id').range(inicio, fim)),
  ])
  return {
    pagamentos: pagamentos as PagamentoFornecedor[],
    itens: itens as ItemContaFornecedor[],
  }
}

export async function registrarPagamentoFornecedor(dados: {
  entrada: string; data: string; tipo: TipoPagamentoFornecedor; valor: number; chave: string; observacao?: string
}) {
  const { error } = await supabase.rpc('registrar_pagamento_fornecedor', {
    p_entrada: dados.entrada, p_data: dados.data, p_tipo: dados.tipo,
    p_valor: dados.valor, p_chave: dados.chave, p_observacao: dados.observacao || null,
  })
  if (error) throw new Error(error.message)
}

export async function estornarPagamentoFornecedor(id: string, motivo: string) {
  const { error } = await supabase.rpc('estornar_pagamento_fornecedor', { p_pagamento: id, p_motivo: motivo })
  if (error) throw new Error(error.message)
}
