import { supabase } from '../lib/supabase'

export interface EntradaMercadoria {
  id: string
  tenant_id: string
  fornecedor_id: string
  usuario_id: string
  data: string
  valor_total: number
  observacao: string | null
  status: 'ABERTA' | 'FINALIZADA' | 'CANCELADA'
}

export interface ItemEntrada {
  id: string
  entrada_id: string
  produto_id: string
  quantidade: number
  custo_unitario: number
  valor_total: number
}

export interface CriarEntrada {
  tenant_id: string
  fornecedor_id: string
  usuario_id: string
  observacao?: string
}

export interface CriarItemEntrada {
  entrada_id: string
  produto_id: string
  quantidade: number
  custo_unitario: number
}

export interface ItemCancelamentoEntrada {
  produto_id: string
  produto: string
  unidade: string
  quantidade_original: number
  quantidade_retirada: number
  quantidade_pendente: number
}

export interface PreviaCancelamentoEntrada {
  valor_pagamentos_ativos: number
  itens: ItemCancelamentoEntrada[]
}

export interface ResultadoCancelamentoEntrada {
  entrada_id: string
  valor_estornado: number
  itens: ItemCancelamentoEntrada[]
}

export interface ReposicaoPendenteEntrada {
  produto_id: string
  quantidade_reposicao: number
  quantidade_atendida: number
}

function objetoJson(valor: unknown): Record<string, unknown> | null {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor)
    ? valor as Record<string, unknown>
    : null
}

function itemCancelamentoJson(valor: unknown): ItemCancelamentoEntrada {
  const item = objetoJson(valor)
  if (!item || typeof item.produto_id !== 'string' || typeof item.produto !== 'string' ||
      typeof item.unidade !== 'string') {
    throw new Error('A resposta do cancelamento da entrada está inválida.')
  }
  const quantidadeOriginal = Number(item.quantidade_original)
  const quantidadeRetirada = Number(item.quantidade_retirada)
  const quantidadePendente = Number(item.quantidade_pendente)
  if (![quantidadeOriginal, quantidadeRetirada, quantidadePendente].every(Number.isFinite)) {
    throw new Error('As quantidades do cancelamento da entrada estão inválidas.')
  }
  return {
    produto_id: item.produto_id,
    produto: item.produto,
    unidade: item.unidade,
    quantidade_original: quantidadeOriginal,
    quantidade_retirada: quantidadeRetirada,
    quantidade_pendente: quantidadePendente,
  }
}

export async function listarEntradas(): Promise<EntradaMercadoria[]> {
  const { data, error } = await supabase
    .from('entrada_mercadoria')
    .select('*')
    .order('data', { ascending: false })

  if (error) {
    throw new Error(error.message)
  }

  return data ?? []
}

export async function obterPreviaCancelamentoEntrada(entradaId: string): Promise<PreviaCancelamentoEntrada> {
  const { data: entrada, error: erroEntrada } = await supabase
    .from('entrada_mercadoria')
    .select('id,status')
    .eq('id', entradaId)
    .single()
  if (erroEntrada) throw new Error(`Não foi possível consultar a entrada: ${erroEntrada.message}`)
  if (!entrada || entrada.status !== 'FINALIZADA') {
    throw new Error('Somente entradas finalizadas podem ser canceladas.')
  }

  const [itens, pagamentos] = await Promise.all([
    supabase.from('item_entrada').select('produto_id,quantidade').eq('entrada_id', entradaId),
    supabase.from('pagamento_fornecedor').select('valor').eq('entrada_id', entradaId).is('estornado_em', null),
  ])
  if (itens.error) throw new Error(`Não foi possível consultar os itens da entrada: ${itens.error.message}`)
  if (pagamentos.error) throw new Error(`Não foi possível consultar os pagamentos: ${pagamentos.error.message}`)
  if (!itens.data?.length) throw new Error('A entrada não possui itens para cancelar.')

  const produtoIds = [...new Set(itens.data.map(item => item.produto_id))]
  const produtos = await supabase
    .from('produto')
    .select('id,nome,unidade,quantidade_estoque')
    .in('id', produtoIds)
  if (produtos.error) throw new Error(`Não foi possível consultar o estoque: ${produtos.error.message}`)
  const produtoPorId = new Map((produtos.data ?? []).map(produto => [produto.id, produto]))
  const quantidadesPorProduto = new Map<string, number>()
  for (const item of itens.data) {
    quantidadesPorProduto.set(
      item.produto_id,
      (quantidadesPorProduto.get(item.produto_id) ?? 0) + Number(item.quantidade),
    )
  }

  const linhas = [...quantidadesPorProduto].map(([produtoId, quantidadeOriginal]) => {
    const produto = produtoPorId.get(produtoId)
    if (!produto) throw new Error('Um produto da entrada não está disponível nesta loja.')
    const quantidadeDisponivel = Math.max(0, Number(produto.quantidade_estoque))
    const quantidadeRetirada = Math.min(quantidadeDisponivel, quantidadeOriginal)
    return {
      produto_id: produtoId,
      produto: produto.nome,
      unidade: produto.unidade,
      quantidade_original: quantidadeOriginal,
      quantidade_retirada: quantidadeRetirada,
      quantidade_pendente: quantidadeOriginal - quantidadeRetirada,
    }
  })

  return {
    valor_pagamentos_ativos: (pagamentos.data ?? []).reduce(
      (total, pagamento) => total + Math.round(Number(pagamento.valor) * 100),
      0,
    ) / 100,
    itens: linhas,
  }
}

export async function cancelarEntradaFornecedor(
  entradaId: string,
  motivo: string,
  confirmaEstorno: boolean,
  confirmaRetirada: boolean,
  valorEstornoEsperado: number,
): Promise<ResultadoCancelamentoEntrada> {
  const { data, error } = await supabase.rpc('cancelar_entrada_fornecedor', {
    p_entrada_id: entradaId,
    p_motivo: motivo,
    p_confirma_estorno: confirmaEstorno,
    p_confirma_retirada: confirmaRetirada,
    p_valor_estorno_esperado: valorEstornoEsperado,
  })
  if (error) throw new Error(error.message)

  const resultado = objetoJson(data)
  if (!resultado || typeof resultado.entrada_id !== 'string' || !Array.isArray(resultado.itens)) {
    throw new Error('A resposta do cancelamento da entrada está inválida.')
  }
  const valorEstornado = Number(resultado.valor_estornado)
  if (!Number.isFinite(valorEstornado)) {
    throw new Error('O valor estornado informado pelo cancelamento está inválido.')
  }
  return {
    entrada_id: resultado.entrada_id,
    valor_estornado: valorEstornado,
    itens: resultado.itens.map(itemCancelamentoJson),
  }
}

export async function listarReposicoesPendentes(
  tenantId: string,
): Promise<ReposicaoPendenteEntrada[]> {
  const { data, error } = await supabase
    .from('estoque_reposicao_pendente')
    .select('produto_id,quantidade_reposicao,quantidade_atendida')
    .eq('tenant_id', tenantId)
  if (error) throw new Error(`Não foi possível consultar as reposições pendentes: ${error.message}`)
  return (data ?? []).map(item => ({
    produto_id: item.produto_id,
    quantidade_reposicao: Number(item.quantidade_reposicao),
    quantidade_atendida: Number(item.quantidade_atendida),
  }))
}

export async function criarEntrada(
  entrada: CriarEntrada,
): Promise<EntradaMercadoria> {
  const { data, error } = await supabase
    .from('entrada_mercadoria')
    .insert({
      tenant_id: entrada.tenant_id,
      fornecedor_id: entrada.fornecedor_id,
      usuario_id: entrada.usuario_id,
      observacao: entrada.observacao || null,
      status: 'ABERTA',
    })
    .select()
    .single()

  if (error) {
    throw new Error(error.message)
  }

  return data
}

export async function adicionarItemEntrada(
  item: CriarItemEntrada,
): Promise<ItemEntrada> {
  const valorTotal = Number(
    (item.quantidade * item.custo_unitario).toFixed(2),
  )

  const { data, error } = await supabase
    .from('item_entrada')
    .insert({
      entrada_id: item.entrada_id,
      produto_id: item.produto_id,
      quantidade: item.quantidade,
      custo_unitario: item.custo_unitario,
      valor_total: valorTotal,
    })
    .select()
    .single()

  if (error) {
    throw new Error(error.message)
  }

  return data
}

export async function listarItensEntrada(
  entradaId: string,
): Promise<ItemEntrada[]> {
  const { data, error } = await supabase
    .from('item_entrada')
    .select('*')
    .eq('entrada_id', entradaId)
    .order('id')

  if (error) {
    throw new Error(error.message)
  }

  return data ?? []
}

export async function finalizarEntrada(
  entradaId: string,
): Promise<string> {
  const { data, error } = await supabase.rpc(
    'finalizar_entrada_mercadoria',
    {
      p_entrada_id: entradaId,
    },
  )

  if (error) {
    throw new Error(error.message)
  }

  return data
}

export async function excluirEntradaAberta(
  entradaId: string,
): Promise<void> {
  const { error } = await supabase
    .from('entrada_mercadoria')
    .delete()
    .eq('id', entradaId)
    .eq('status', 'ABERTA')

  if (error) {
    throw new Error(error.message)
  }
}