import { supabase } from '../lib/supabase'
import type { ItemCarrinho } from '../hooks/useCarrinho'

// Romaneio is created atomically when an order is finalized. Drafts have none.
export async function buscarUltimoPreco(produtoId: string, tenantId: string, signal: AbortSignal): Promise<number | null> {
  const { data, error } = await supabase.from('romaneio')
    .select('venda!inner(tenant_id,status,item_venda!inner(id,produto_id,preco_unitario))')
    .eq('venda.tenant_id', tenantId)
    .eq('venda.item_venda.produto_id', produtoId)
    .neq('venda.status', 'CANCELADA')
    .order('data_geracao', { ascending: false })
    .order('numero', { ascending: false })
    .order('id', { ascending: false })
    .order('id', { referencedTable: 'venda.item_venda', ascending: false })
    .limit(1).abortSignal(signal)
  if (error) throw new Error('Não foi possível consultar o último preço. Informe o valor manualmente.')
  const rows = data as unknown as { venda: { item_venda: { preco_unitario: number | string }[] } }[]
  const valor = rows[0]?.venda.item_venda[0]?.preco_unitario
  if (valor === undefined) return null
  const preco = Number(valor)
  return Number.isFinite(preco) && preco >= 0 ? preco : null
}

export interface Vendedor {
  id: string
  nome: string
}

export interface VendaResumo {
  id: string
  numero: number
  dataVenda: string
  clienteId: string
  cliente: string
  vendedor: string
  valorTotal: number
  saldo: number
  status: 'EM_ABERTO' | 'PAGA' | 'VENCIDA' | 'CANCELADA'
  tipoVenda: 'AVISTA' | 'PRAZO'
}

export interface FinalizarVendaInput {
  chave: string
  tenantId: string
  clienteId: string
  vendedorId: string
  tipoVenda: 'AVISTA' | 'PRAZO'
  formaPagamento: 'DINHEIRO' | 'CARTAO' | 'PIX' | null
  pixContaId?: string | null
  prazoDias: number | null
  itens: ItemCarrinho[]
}

export interface ItemRomaneio {
  id: string
  produtoCodigo?: string
  produtoId: string
  produto: string
  unidade: string
  quantidade: number
  precoUnitario: number
  valorTotal: number
}

export interface RomaneioVenda {
  id: string
  tenantId: string
  tenantNome: string
  pixKey?: string | null
  pixName?: string | null
  pixCity?: string | null
  tenantEmail?: string | null
  clienteCidade?: string | null
  clienteBairro?: string | null
  clienteCep?: string | null
  tenantLogo: string | null
  tenantDocumento: string | null
  tenantTelefone: string | null
  tenantEndereco: string | null
  numeroVenda: number
  numeroRomaneio: number
  dataVenda: string
  cliente: string
  clienteDocumento: string | null
  clienteTelefone: string | null
  clienteEmail: string | null
  clienteEndereco: string | null
  vendedor: string
  tipoVenda: 'AVISTA' | 'PRAZO'
  formaPagamento: 'DINHEIRO' | 'CARTAO' | 'PIX' | 'COMPOSTO' | null
  prazoDias: number | null
  dataVencimento: string | null
  valorTotal: number
  valorPago: number
  saldo: number
  status: string
  itens: ItemRomaneio[]
}

export async function listarVendedores(
  tenantId: string,
): Promise<Vendedor[]> {
  const { data, error } = await supabase
    .from('usuario')
    .select('id, nome')
    .eq('tenant_id', tenantId)
    .eq('ativo', true)
    .order('nome')

  if (error) {
    throw new Error(`Não foi possível carregar os vendedores: ${error.message}`)
  }

  return data ?? []
}

export async function listarVendas(
  tenantId: string,
): Promise<VendaResumo[]> {
  const { data: vendas, error } = await supabase
    .from('venda')
    .select(
      'id, numero, data_venda, cliente_id, vendedor_id, valor_total, saldo, status, tipo_venda, romaneio!inner(id)',
    )
    .eq('tenant_id', tenantId)
    .order('data_venda', { ascending: false })
    .limit(100)

  if (error) {
    throw new Error(`Não foi possível carregar as vendas: ${error.message}`)
  }

  if (vendas.length === 0) return []

  const [clientesResult, vendedoresResult] = await Promise.all([
    supabase
      .from('cliente')
      .select('id, nome')
      .eq('tenant_id', tenantId),
    supabase
      .from('usuario')
      .select('id, nome')
      .eq('tenant_id', tenantId),
  ])

  if (clientesResult.error) {
    throw new Error(
      `Não foi possível carregar os clientes das vendas: ${clientesResult.error.message}`,
    )
  }

  if (vendedoresResult.error) {
    throw new Error(
      `Não foi possível carregar os vendedores das vendas: ${vendedoresResult.error.message}`,
    )
  }

  const clientesPorId = new Map(
    clientesResult.data.map((cliente) => [cliente.id, cliente.nome]),
  )
  const vendedoresPorId = new Map(
    vendedoresResult.data.map((vendedor) => [vendedor.id, vendedor.nome]),
  )

  return vendas.map((venda) => ({
    id: venda.id,
    numero: venda.numero,
    dataVenda: venda.data_venda,
    clienteId: venda.cliente_id,
    cliente: clientesPorId.get(venda.cliente_id) ?? 'Cliente removido',
    vendedor: vendedoresPorId.get(venda.vendedor_id) ?? 'Vendedor removido',
    valorTotal: Number(venda.valor_total),
    saldo: Number(venda.saldo),
    status: venda.status,
    tipoVenda: venda.tipo_venda,
  }))
}

export async function finalizarVenda(
  input: FinalizarVendaInput,
): Promise<string> {
  const { data, error } = await supabase.rpc('registrar_venda', {
    p_tenant_id: input.tenantId,
    p_cliente_id: input.clienteId,
    p_vendedor_id: input.vendedorId,
    p_tipo: input.tipoVenda,
    p_forma: input.formaPagamento,
    p_pix_conta_id: input.pixContaId ?? null,
    p_prazo: input.prazoDias,
    p_chave: input.chave,
    p_itens: input.itens.map(item => ({
      produto_id: item.produto.id,
      quantidade: item.quantidade,
      preco: item.preco_unitario,
    })),
  })
  if (error) throw new Error(error.message || 'Não foi possível confirmar a venda. Tente novamente.')
  return data as string
}

export async function buscarRomaneio(
  vendaId: string,
): Promise<RomaneioVenda> {
  const { data: venda, error: erroVenda } = await supabase
    .from('venda')
    .select(
      'id, tenant_id, numero, data_venda, cliente_id, vendedor_id, tipo_venda, forma_pagamento, prazo_dias, data_vencimento, valor_total, valor_pago, saldo, status, pix_destino, pix_recebedor, pix_cidade',
    )
    .eq('id', vendaId)
    .single()

  if (erroVenda) {
    throw new Error(`Não foi possível carregar a venda: ${erroVenda.message}`)
  }

  const [
    tenantResult,
    clienteResult,
    vendedorResult,
    itensResult,
    romaneioResult,
  ] =
    await Promise.all([
      supabase
        .from('tenant')
        .select('nome, logo, logo_url, documento, telefone, endereco, email, pix_key, pix_receiver_name, pix_city')
        .eq('id', venda.tenant_id)
        .single(),
      supabase
        .from('cliente')
        .select('nome, cpf_cnpj, telefone, email, endereco')
        .eq('id', venda.cliente_id)
        .single(),
      supabase
        .from('usuario')
        .select('nome')
        .eq('id', venda.vendedor_id)
        .single(),
      supabase
        .from('item_venda')
        .select('id, produto_id, quantidade, preco_unitario, valor_total')
        .eq('venda_id', vendaId)
        .order('id'),
      supabase
        .from('romaneio')
        .select('numero')
        .eq('venda_id', vendaId)
        .single(),
    ])

  if (clienteResult.error) {
    throw new Error(
      `Não foi possível carregar o cliente: ${clienteResult.error.message}`,
    )
  }

  if (tenantResult.error) {
    throw new Error(
      `Não foi possível carregar a loja: ${tenantResult.error.message}`,
    )
  }

  if (vendedorResult.error) {
    throw new Error(
      `Não foi possível carregar o vendedor: ${vendedorResult.error.message}`,
    )
  }

  if (itensResult.error) {
    throw new Error(
      `Não foi possível carregar os itens: ${itensResult.error.message}`,
    )
  }

  if (romaneioResult.error) {
    throw new Error(
      `Não foi possível carregar o romaneio: ${romaneioResult.error.message}`,
    )
  }

  const produtoIds = [...new Set(itensResult.data.map((item) => item.produto_id))]
  const { data: produtos, error: erroProdutos } = await supabase
    .from('produto')
    .select('id, nome, unidade')
    .in('id', produtoIds)

  if (erroProdutos) {
    throw new Error(
      `Não foi possível carregar os produtos do romaneio: ${erroProdutos.message}`,
    )
  }

  const produtoPorId = new Map(
    produtos.map((produto) => [produto.id, produto]),
  )

  return {
    id: venda.id,
    tenantId: venda.tenant_id,
    tenantNome: tenantResult.data.nome,
    tenantLogo: tenantResult.data.logo_url || tenantResult.data.logo,
    tenantEmail: tenantResult.data.email,
    pixKey: venda.pix_destino ?? tenantResult.data.pix_key,
    pixName: venda.pix_recebedor ?? tenantResult.data.pix_receiver_name,
    pixCity: venda.pix_cidade ?? tenantResult.data.pix_city,
    tenantDocumento: tenantResult.data.documento,
    tenantTelefone: tenantResult.data.telefone,
    tenantEndereco: tenantResult.data.endereco,
    numeroVenda: venda.numero,
    numeroRomaneio: romaneioResult.data.numero,
    dataVenda: venda.data_venda,
    cliente: clienteResult.data.nome,
    clienteDocumento: clienteResult.data.cpf_cnpj,
    clienteTelefone: clienteResult.data.telefone,
    clienteEmail: clienteResult.data.email,
    clienteEndereco: clienteResult.data.endereco,
    vendedor: vendedorResult.data.nome,
    tipoVenda: venda.tipo_venda,
    formaPagamento: venda.forma_pagamento,
    prazoDias: venda.prazo_dias,
    dataVencimento: venda.data_vencimento,
    valorTotal: Number(venda.valor_total),
    valorPago: Number(venda.valor_pago),
    saldo: Number(venda.saldo),
    status: venda.status,
    itens: itensResult.data.map((item) => {
      const produto = produtoPorId.get(item.produto_id)

      if (!produto) {
        throw new Error(
          `Produto ${item.produto_id} não encontrado para o item do romaneio.`,
        )
      }

      return {
        id: item.id,
        produtoId: item.produto_id,
        produto: produto.nome,
        unidade: produto.unidade,
        quantidade: Number(item.quantidade),
        precoUnitario: Number(item.preco_unitario),
        valorTotal: Number(item.valor_total),
      }
    }),
  }
}

export async function cancelarVenda(
  id: string,
  motivo: string,
  confirmaEstorno: boolean,
  confirmaEstoque: boolean,
): Promise<void> {
  const { error } = await supabase.rpc('cancelar_venda', {
    p_venda_id: id,
    p_motivo: motivo,
    p_confirma_estorno: confirmaEstorno,
    p_confirma_estoque: confirmaEstoque,
  })
  if (error) throw new Error(error.message)
}
