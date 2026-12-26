import { supabase } from '../lib/supabase'

export type TipoMovimentacao =
  | 'venda'
  | 'recebimento'
  | 'entrada'
  | 'pagamento-fornecedor'
  | 'estorno-fornecedor'
  | 'devolucao'
  | 'cancelamento'
  | 'cancelamento-entrada'
  | 'correcao'

export interface MovimentacaoResumo {
  id: string
  tipo: TipoMovimentacao
  data: string
  nome: string
  valor: number
  status: string
  tenantId?: string
}

export interface PaginaMovimentacoes {
  itens: MovimentacaoResumo[]
  total: number
}

export interface CampoMovimentacao {
  rotulo: string
  valor: string
}

export interface SecaoMovimentacao {
  titulo: string
  campos: CampoMovimentacao[]
}

export interface HistoricoMovimentacao {
  id: string
  data: string
  tipo: string
  descricao: string
  antes: unknown
  depois: unknown
  usuario: string
}

export interface DetalheMovimentacao {
  titulo: string
  resumo: MovimentacaoResumo
  secoes: SecaoMovimentacao[]
  historico: HistoricoMovimentacao[]
  edicao?: {
    tipo: 'recebimento' | 'pagamento-fornecedor'
    valor: number
    forma: string
    data: string
    observacao: string
    limite: number
    pixDestino?: string | null
    pixContas?: { nome: string; pixKey: string }[]
  }
}

const moeda = (valor: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor)

const dataHora = (valor: string | null | undefined) =>
  valor
    ? new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date(valor))
    : '—'

function checarErro(error: { message: string } | null, entidade: string) {
  if (error) throw new Error(`Não foi possível carregar ${entidade}: ${error.message}`)
}

function exigirLinha<T>(data: T | null, error: { message: string } | null, entidade: string): T {
  checarErro(error, entidade)
  if (data === null) throw new Error(`${entidade} não encontrado.`)
  return data
}

function objetoJson(valor: unknown): Record<string, unknown> | null {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor)
    ? valor as Record<string, unknown>
    : null
}

function secao(titulo: string, campos: [string, string | number | null | undefined][]): SecaoMovimentacao {
  return {
    titulo,
    campos: campos.map(([rotulo, valor]) => ({ rotulo, valor: valor == null || valor === '' ? '—' : String(valor) })),
  }
}

async function carregarHistorico(entidade: string | string[], entidadeId: string): Promise<HistoricoMovimentacao[]> {
  const entidades = Array.isArray(entidade) ? entidade : [entidade]
  const [historico, correcoes] = await Promise.all([
    supabase
    .from('historico')
    .select('id,data_hora,tipo_operacao,descricao,valor_anterior,valor_novo,usuario_id')
    .in('entidade', entidades)
    .eq('entidade_id', entidadeId)
    .order('data_hora', { ascending: false })
    ,
    supabase
      .from('movimentacao_correcao')
      .select('id,criado_em,entidade,usuario_id,motivo,valor_anterior,valor_novo')
      .in('entidade', entidades)
      .eq('entidade_id', entidadeId)
      .order('criado_em', { ascending: false }),
  ])
  checarErro(historico.error, 'o histórico')
  checarErro(correcoes.error, 'as correções registradas')
  const historicoRows = (historico.data ?? []).map(row => ({
    id: row.id,
    data: row.data_hora,
    tipo: row.tipo_operacao,
    descricao: row.descricao,
    antes: row.valor_anterior,
    depois: row.valor_novo,
    usuarioId: row.usuario_id,
  }))
  const correcaoRows = (correcoes.data ?? []).map(row => ({
    id: row.id,
    data: row.criado_em,
    tipo: 'CORRECAO',
    descricao: row.motivo,
    antes: row.valor_anterior,
    depois: row.valor_novo,
    usuarioId: row.usuario_id,
  }))
  const rows = [...historicoRows, ...correcaoRows]
  const usuarioIds = [...new Set(rows.flatMap(row => row.usuarioId ? [row.usuarioId] : []))]
  const nomes = new Map<string, string>()
  if (usuarioIds.length) {
    const usuarios = await supabase.from('usuario').select('id,nome').in('id', usuarioIds)
    checarErro(usuarios.error, 'os responsáveis pelo histórico')
    for (const usuario of usuarios.data ?? []) nomes.set(usuario.id, usuario.nome)
  }
  return rows
    .map(row => ({
      id: row.id,
      data: row.data,
      tipo: row.tipo,
      descricao: row.descricao,
      antes: row.antes,
      depois: row.depois,
      usuario: row.usuarioId ? nomes.get(row.usuarioId) ?? 'Usuário indisponível' : 'Sistema',
    }))
    .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime())
}

export async function listarMovimentacoes(input: {
  tenantId: string | null
  tipo: TipoMovimentacao | null
  busca: string
  pagina: number
}): Promise<PaginaMovimentacoes> {
  const { data, error } = await supabase.rpc('listar_movimentacoes', {
    p_tenant: input.tenantId,
    p_tipo: input.tipo,
    p_busca: input.busca,
    p_pagina: input.pagina,
    p_tamanho: 50,
  })
  checarErro(error, 'as movimentações')
  if (!data || typeof data !== 'object' || !('itens' in data) || !('total' in data)) {
    throw new Error('A resposta do histórico de movimentações está inválida.')
  }
  const resultado = data as { itens: MovimentacaoResumo[]; total: number }
  return {
    itens: resultado.itens.map(item => ({ ...item, valor: Number(item.valor) })),
    total: Number(resultado.total),
  }
}

export async function detalharMovimentacao(tipo: TipoMovimentacao, id: string): Promise<DetalheMovimentacao> {
  if (tipo === 'venda') {
    const resultadoVenda = await supabase.from('venda').select('*').eq('id', id).single()
    const venda = exigirLinha(resultadoVenda.data, resultadoVenda.error, 'a venda')
    const [cliente, vendedor, itens, pagamentos, devolucoes, historico] = await Promise.all([
      supabase.from('cliente').select('nome,cpf_cnpj,telefone').eq('id', venda.cliente_id).single(),
      supabase.from('usuario').select('nome').eq('id', venda.vendedor_id).single(),
      supabase.from('item_venda').select('id,produto_id,quantidade,preco_unitario,valor_total').eq('venda_id', id).order('id'),
      supabase.from('pagamento_aplicacao').select('id,pagamento_id,valor_aplicado').eq('venda_id', id).order('id'),
      supabase.from('devolucao').select('id,data,valor_total,valor_abatido,valor_estornado,motivo,status').eq('venda_id', id).order('data'),
      carregarHistorico('venda', id),
    ])
    const clienteData = exigirLinha(cliente.data, cliente.error, 'o cliente da venda')
    const vendedorData = exigirLinha(vendedor.data, vendedor.error, 'o vendedor')
    checarErro(itens.error, 'os itens da venda')
    checarErro(pagamentos.error, 'os recebimentos aplicados')
    checarErro(devolucoes.error, 'as devoluções')
    const produtoIds = [...new Set((itens.data ?? []).map(item => item.produto_id))]
    const produtos = produtoIds.length ? await supabase.from('produto').select('id,nome,unidade').in('id', produtoIds) : { data: [], error: null }
    checarErro(produtos.error, 'os produtos da venda')
    const nomesProdutos = new Map((produtos.data ?? []).map(product => [product.id, product.nome]))
    const valor = Number(venda.valor_total)
    const resumo = { id, tipo, data: venda.data_venda, nome: clienteData.nome, valor, status: venda.status }
    return {
      titulo: `Venda #${venda.numero}`,
      resumo,
      secoes: [
        secao('Venda', [['Cliente', clienteData.nome], ['Documento', clienteData.cpf_cnpj], ['Telefone', clienteData.telefone], ['Vendedor', vendedorData.nome], ['Data e hora', dataHora(venda.data_venda)], ['Tipo', venda.tipo_venda], ['Forma de pagamento', venda.forma_pagamento], ['Valor total', moeda(valor)], ['Valor recebido', moeda(Number(venda.valor_pago))], ['Saldo', moeda(Number(venda.saldo))], ['Status', venda.status]]),
        secao('Itens', (itens.data ?? []).map(item => [`${nomesProdutos.get(item.produto_id) ?? 'Produto indisponível'} · ${item.quantidade} × ${moeda(Number(item.preco_unitario))}`, moeda(Number(item.valor_total))])),
        secao('Recebimentos aplicados', await Promise.all((pagamentos.data ?? []).map(async app => {
          const paymentResult = await supabase.from('pagamento').select('data,forma_pagamento,valor,status').eq('id', app.pagamento_id).single()
          const payment = exigirLinha(paymentResult.data, paymentResult.error, 'o recebimento aplicado')
          return [`${dataHora(payment.data)} · ${payment.forma_pagamento} · ${payment.status}`, `${moeda(Number(app.valor_aplicado))} de ${moeda(Number(payment.valor))}`] as [string, string]
        }))),
        secao('Devoluções relacionadas', (devolucoes.data ?? []).map(item => [`${dataHora(item.data)} · ${item.status}`, `${moeda(Number(item.valor_total))} · abatido ${moeda(Number(item.valor_abatido ?? 0))} · estornado ${moeda(Number(item.valor_estornado ?? 0))}`])),
      ],
      historico,
    }
  }

  if (tipo === 'recebimento') {
    const resultadoPagamento = await supabase.from('pagamento')
      .select('id,tenant_id,cliente_id,valor,forma_pagamento,data,observacao,status,pix_destino,venda_referencia_id')
      .eq('id', id).single()
    const payment = exigirLinha(resultadoPagamento.data, resultadoPagamento.error, 'o recebimento')
    const [cliente, aplicacoes, historico, vendasAbertas, contasPix] = await Promise.all([
      supabase.from('cliente').select('nome,cpf_cnpj,telefone').eq('id', payment.cliente_id).single(),
      supabase.from('pagamento_aplicacao').select('id,venda_id,valor_aplicado').eq('pagamento_id', id).order('id'),
      carregarHistorico(['pagamento', 'recebimento'], id),
      supabase.from('venda')
        .select('id,numero,saldo,valor_total,valor_pago,status,tipo_venda')
        .eq('cliente_id', payment.cliente_id).eq('tenant_id', payment.tenant_id).neq('status', 'CANCELADA'),
      supabase.from('tenant_pix_conta').select('nome,pix_key').eq('tenant_id', payment.tenant_id).order('criada_em').order('id'),
    ])
    const clienteData = exigirLinha(cliente.data, cliente.error, 'o cliente do recebimento')
    checarErro(aplicacoes.error, 'as aplicações do recebimento')
    checarErro(vendasAbertas.error, 'os saldos do cliente')
    checarErro(contasPix.error, 'as contas Pix da loja')
    const valor = Number(payment.valor)
    const numeroVendaLegada = /^Pagamento referente à venda (\d+)$/.exec(payment.observacao ?? '')?.[1]
    const vendaLegada = !(aplicacoes.data ?? []).length && !payment.venda_referencia_id && numeroVendaLegada
      ? (vendasAbertas.data ?? []).find(row =>
          String(row.numero) === numeroVendaLegada
          && row.tipo_venda === 'AVISTA'
          && Number(row.valor_total) === valor
          && Number(row.valor_pago) >= valor
          && Number(row.saldo) === 0
          && row.status === 'PAGA')
      : undefined
    const aplicacoesAtuais = (aplicacoes.data ?? []).length
      ? aplicacoes.data ?? []
      : vendaLegada ? [{ id: `legado-${id}`, venda_id: vendaLegada.id, valor_aplicado: valor }] : []
    const vendaIds = [...new Set(aplicacoesAtuais.map(app => app.venda_id))]
    const vendas = vendaIds.length ? await supabase.from('venda').select('id,numero').in('id', vendaIds) : { data: [], error: null }
    checarErro(vendas.error, 'as vendas relacionadas')
    const numeros = new Map((vendas.data ?? []).map(row => [row.id, row.numero]))
    return {
      titulo: 'Recebimento',
      resumo: { id, tipo, data: payment.data, nome: clienteData.nome, valor, status: payment.status },
      secoes: [
        secao('Recebimento', [['Cliente', clienteData.nome], ['Documento', clienteData.cpf_cnpj], ['Telefone', clienteData.telefone], ['Data e hora', dataHora(payment.data)], ['Valor', moeda(valor)], ['Forma', payment.forma_pagamento], ['Destino Pix', payment.pix_destino], ['Status', payment.status], ['Observação', payment.observacao], ['Identificador', id]]),
        secao('Aplicações', aplicacoesAtuais.map(app => [`Venda #${numeros.get(app.venda_id) ?? app.venda_id}`, moeda(Number(app.valor_aplicado))])),
      ],
      historico,
      edicao: payment.status === 'REGISTRADO' ? {
        tipo: 'recebimento',
        valor,
        forma: payment.forma_pagamento,
        data: payment.data,
        observacao: payment.observacao ?? '',
        limite: (vendasAbertas.data ?? []).reduce((total, row) => total + Number(row.saldo), 0)
          + aplicacoesAtuais.reduce((total, row) => total + Number(row.valor_aplicado), 0),
        pixDestino: payment.pix_destino,
        pixContas: (contasPix.data ?? []).map(row => ({ nome: row.nome, pixKey: row.pix_key })),
      } : undefined,
    }
  }

  if (tipo === 'entrada') {
    const resultadoEntrada = await supabase.from('entrada_mercadoria').select('*').eq('id', id).single()
    const entrada = exigirLinha(resultadoEntrada.data, resultadoEntrada.error, 'a entrada de mercadoria')
    const [fornecedor, itens, pagamentos, historico] = await Promise.all([
      supabase.from('fornecedor').select('nome,documento,telefone').eq('id', entrada.fornecedor_id).single(),
      supabase.from('item_entrada').select('id,produto_id,quantidade,custo_unitario,valor_total').eq('entrada_id', id).order('id'),
      supabase.from('pagamento_fornecedor').select('id,data,tipo,valor,estornado_em,motivo_estorno').eq('entrada_id', id).order('data'),
      carregarHistorico(['entrada_mercadoria', 'entrada'], id),
    ])
    const fornecedorData = exigirLinha(fornecedor.data, fornecedor.error, 'o fornecedor')
    checarErro(itens.error, 'os itens da entrada')
    checarErro(pagamentos.error, 'os pagamentos da entrada')
    const produtoIds = [...new Set((itens.data ?? []).map(item => item.produto_id))]
    const produtos = produtoIds.length ? await supabase.from('produto').select('id,nome,unidade').in('id', produtoIds) : { data: [], error: null }
    checarErro(produtos.error, 'os produtos da entrada')
    const nomes = new Map((produtos.data ?? []).map(item => [item.id, item.nome]))
    const valor = Number(entrada.valor_total)
    return {
      titulo: 'Entrada de mercadoria',
      resumo: { id, tipo, data: entrada.data, nome: fornecedorData.nome, valor, status: entrada.status },
      secoes: [
        secao('Entrada', [['Fornecedor', fornecedorData.nome], ['Documento', fornecedorData.documento], ['Telefone', fornecedorData.telefone], ['Data e hora', dataHora(entrada.data)], ['Valor total', moeda(valor)], ['Status', entrada.status], ['Observação', entrada.observacao], ['Identificador', id]]),
        secao('Itens', (itens.data ?? []).map(item => [`${nomes.get(item.produto_id) ?? 'Produto indisponível'} · ${item.quantidade} × ${moeda(Number(item.custo_unitario))}`, moeda(Number(item.valor_total))])),
        secao('Pagamentos ao fornecedor', (pagamentos.data ?? []).map(item => [`${item.data} · ${item.tipo}${item.estornado_em ? ' · ESTORNADO' : ''}`, `${moeda(Number(item.valor))}${item.motivo_estorno ? ` · ${item.motivo_estorno}` : ''}`])),
      ],
      historico,
    }
  }

  if (tipo === 'pagamento-fornecedor' || tipo === 'estorno-fornecedor') {
    const resultadoPagamento = await supabase.from('pagamento_fornecedor').select('*').eq('id', id).single()
    const payment = exigirLinha(resultadoPagamento.data, resultadoPagamento.error, 'o pagamento ao fornecedor')
    const resultadoEntrada = await supabase.from('entrada_mercadoria').select('id,fornecedor_id,valor_total,data').eq('id', payment.entrada_id).single()
    const entrada = exigirLinha(resultadoEntrada.data, resultadoEntrada.error, 'a entrada relacionada')
    const [fornecedor, historico, outrosPagamentos] = await Promise.all([
      supabase.from('fornecedor').select('nome').eq('id', entrada.fornecedor_id).single(),
      carregarHistorico(['pagamento_fornecedor', 'pagamento-fornecedor'], id),
      supabase.from('pagamento_fornecedor').select('valor').eq('entrada_id', entrada.id).is('estornado_em', null).neq('id', id),
    ])
    const fornecedorData = exigirLinha(fornecedor.data, fornecedor.error, 'o fornecedor')
    checarErro(outrosPagamentos.error, 'os pagamentos da entrada')
    const limite = Number(entrada.valor_total) - (outrosPagamentos.data ?? []).reduce((total, row) => total + Number(row.valor), 0)
    const valor = Number(payment.valor)
    return {
      titulo: tipo === 'estorno-fornecedor' ? 'Estorno de pagamento ao fornecedor' : 'Pagamento a fornecedor',
      resumo: { id, tipo, data: tipo === 'estorno-fornecedor' ? payment.estornado_em ?? `${payment.data}T12:00:00-03:00` : `${payment.data}T12:00:00-03:00`, nome: fornecedorData.nome, valor, status: payment.estornado_em ? 'ESTORNADO' : 'REGISTRADO' },
      secoes: [
        secao('Pagamento', [['Fornecedor', fornecedorData.nome], ['Data', payment.data], ['Valor', moeda(valor)], ['Forma', payment.tipo], ['Status', payment.estornado_em ? 'Estornado' : 'Registrado'], ['Data do estorno', payment.estornado_em], ['Motivo do estorno', payment.motivo_estorno], ['Observação', payment.observacao], ['Identificador', id]]),
        secao('Entrada relacionada', [['Identificador', entrada.id], ['Data', entrada.data], ['Valor total', moeda(Number(entrada.valor_total))]]),
      ],
      historico,
      edicao: payment.estornado_em ? undefined : {
        tipo: 'pagamento-fornecedor',
        valor,
        forma: payment.tipo,
        data: payment.data,
        observacao: payment.observacao ?? '',
        limite,
      },
    }
  }

  if (tipo === 'devolucao') {
    const resultadoDevolucao = await supabase.from('devolucao').select('*').eq('id', id).single()
    const devolucao = exigirLinha(resultadoDevolucao.data, resultadoDevolucao.error, 'a devolução')
    const [venda, itens, historico] = await Promise.all([
      supabase.from('venda').select('id,numero,cliente_id').eq('id', devolucao.venda_id).single(),
      supabase.from('item_devolucao').select('id,item_venda_id,produto_id,quantidade,valor_unitario,valor_total').eq('devolucao_id', id).order('id'),
      carregarHistorico('devolucao', id),
    ])
    const vendaData = exigirLinha(venda.data, venda.error, 'a venda relacionada')
    checarErro(itens.error, 'os itens devolvidos')
    const [cliente, produtos] = await Promise.all([
      supabase.from('cliente').select('nome').eq('id', vendaData.cliente_id).single(),
      (itens.data ?? []).length ? supabase.from('produto').select('id,nome').in('id', [...new Set((itens.data ?? []).map(item => item.produto_id))]) : Promise.resolve({ data: [], error: null }),
    ])
    const clienteData = exigirLinha(cliente.data, cliente.error, 'o cliente')
    checarErro(produtos.error, 'os produtos devolvidos')
    const nomes = new Map((produtos.data ?? []).map(item => [item.id, item.nome]))
    const valor = Number(devolucao.valor_total)
    return {
      titulo: 'Devolução',
      resumo: { id, tipo, data: devolucao.data, nome: clienteData.nome, valor, status: devolucao.status },
      secoes: [
        secao('Devolução', [['Cliente', clienteData.nome], ['Venda', `#${vendaData.numero}`], ['Data e hora', dataHora(devolucao.data)], ['Valor total', moeda(valor)], ['Abatido da dívida', moeda(Number(devolucao.valor_abatido ?? 0))], ['Estorno informado', moeda(Number(devolucao.valor_estornado ?? 0))], ['Motivo', devolucao.motivo], ['Status', devolucao.status]]),
        secao('Itens devolvidos', (itens.data ?? []).map(item => [`${nomes.get(item.produto_id) ?? 'Produto indisponível'} · ${item.quantidade} × ${moeda(Number(item.valor_unitario))}`, moeda(Number(item.valor_total))])),
      ],
      historico,
    }
  }

  if (tipo === 'correcao') {
    const resultadoCorrecao = await supabase.from('movimentacao_correcao')
      .select('id,entidade,entidade_id,usuario_id,motivo,valor_anterior,valor_novo,criado_em')
      .eq('id', id).single()
    const correcao = exigirLinha(resultadoCorrecao.data, resultadoCorrecao.error, 'a correção')
    const historico = await carregarHistorico(correcao.entidade, correcao.entidade_id)
    const valorAnterior = correcao.valor_anterior as Record<string, unknown>
    const valorNovo = correcao.valor_novo as Record<string, unknown>
    const valor = Number(valorNovo.valor_total ?? valorNovo.valor ?? valorAnterior.valor_total ?? valorAnterior.valor ?? 0)
    const resumo = {
      id, tipo, data: correcao.criado_em,
      nome: `${correcao.entidade} · ${correcao.entidade_id}`,
      valor, status: 'CORRIGIDO',
    }
    return {
      titulo: `Correção de ${correcao.entidade}`,
      resumo,
      secoes: [
        secao('Correção registrada', [['Motivo', correcao.motivo], ['Data e hora', dataHora(correcao.criado_em)], ['Registro original', correcao.entidade_id], ['Valor anterior', JSON.stringify(correcao.valor_anterior)], ['Valor corrigido', JSON.stringify(correcao.valor_novo)]]),
      ],
      historico,
    }
  }

  if (tipo === 'cancelamento-entrada') {
    const resultadoRegistro = await supabase.from('historico').select('*')
      .eq('id', id).eq('entidade', 'entrada_mercadoria').eq('tipo_operacao', 'CANCELAMENTO').single()
    const registro = exigirLinha(resultadoRegistro.data, resultadoRegistro.error, 'o cancelamento da entrada')
    const [resultadoEntrada, historico] = await Promise.all([
      supabase.from('entrada_mercadoria').select('id,tenant_id,fornecedor_id,data,valor_total,status')
        .eq('id', registro.entidade_id).single(),
      carregarHistorico('entrada_mercadoria', registro.entidade_id),
    ])
    const entrada = exigirLinha(resultadoEntrada.data, resultadoEntrada.error, 'a entrada cancelada')
    const fornecedor = await supabase.from('fornecedor').select('nome')
      .eq('id', entrada.fornecedor_id).single()
    const fornecedorData = exigirLinha(fornecedor.data, fornecedor.error, 'o fornecedor')
    const estadoNovo = objetoJson(registro.valor_novo)
    const linhas = Array.isArray(estadoNovo?.itens) ? estadoNovo.itens : []
    const itens = linhas.map(valor => {
      const item = objetoJson(valor)
      if (!item) throw new Error('Os itens do cancelamento da entrada estão inválidos.')
      return {
        produto: typeof item.produto === 'string' ? item.produto : 'Produto indisponível',
        unidade: typeof item.unidade === 'string' ? item.unidade : '',
        original: Number(item.quantidade_original ?? 0),
        retirada: Number(item.quantidade_retirada ?? 0),
        pendente: Number(item.quantidade_pendente ?? 0),
      }
    })
    const valor = Number(entrada.valor_total)
    const valorEstornado = Number(estadoNovo?.valor_estornado ?? 0)
    return {
      titulo: `Cancelamento da entrada #${entrada.id.slice(0, 8).toUpperCase()}`,
      resumo: { id, tipo, data: registro.data_hora, nome: fornecedorData.nome, valor, status: entrada.status },
      secoes: [
        secao('Cancelamento', [
          ['Fornecedor', fornecedorData.nome],
          ['Entrada', `#${entrada.id.slice(0, 8).toUpperCase()}`],
          ['Data e hora', dataHora(registro.data_hora)],
          ['Valor da entrada', moeda(valor)],
          ['Pagamentos estornados', moeda(valorEstornado)],
          ['Motivo', registro.descricao],
          ['Status atual', entrada.status],
        ]),
        secao('Estoque retirado', itens.map(item => [
          `${item.produto} · quantidade original ${item.original} ${item.unidade}`,
          `${item.retirada} ${item.unidade} retiradas`,
        ])),
        secao('Reposição pendente', itens.filter(item => item.pendente > 0).map(item => [
          item.produto,
          `${item.pendente} ${item.unidade}`,
        ])),
      ],
      historico,
    }
  }

  const resultadoRegistro = await supabase.from('historico').select('*').eq('id', id).eq('entidade', 'venda').eq('tipo_operacao', 'CANCELAMENTO').single()
  const registro = exigirLinha(resultadoRegistro.data, resultadoRegistro.error, 'o cancelamento')
  const [venda, historico] = await Promise.all([
    supabase.from('venda').select('id,numero,cliente_id,valor_total,status').eq('id', registro.entidade_id).single(),
    carregarHistorico('venda', registro.entidade_id),
  ])
  const vendaData = exigirLinha(venda.data, venda.error, 'a venda cancelada')
  const cliente = await supabase.from('cliente').select('nome').eq('id', vendaData.cliente_id).single()
  const clienteData = exigirLinha(cliente.data, cliente.error, 'o cliente')
  const valor = Number(vendaData.valor_total)
  return {
    titulo: `Cancelamento da venda #${vendaData.numero}`,
    resumo: { id, tipo, data: registro.data_hora, nome: clienteData.nome, valor, status: 'CANCELADA' },
    secoes: [
      secao('Cancelamento', [['Cliente', clienteData.nome], ['Venda', `#${vendaData.numero}`], ['Data e hora', dataHora(registro.data_hora)], ['Valor da venda', moeda(valor)], ['Motivo', registro.descricao], ['Status atual', vendaData.status]]),
      secao('Estado anterior', Object.entries((registro.valor_anterior ?? {}) as Record<string, unknown>).map(([key, value]) => [key, String(value ?? '—')])),
      secao('Estado após o cancelamento', Object.entries((registro.valor_novo ?? {}) as Record<string, unknown>).map(([key, value]) => [key, String(value ?? '—')])),
    ],
    historico,
  }
}

export async function corrigirRecebimento(input: {
  id: string
  valor: number
  forma: string
  data: string
  pixDestino: string | null
  observacao: string
  motivo: string
}) {
  const { error } = await supabase.rpc('corrigir_pagamento_cliente', {
    p_pagamento: input.id,
    p_valor: input.valor,
    p_forma: input.forma,
    p_data: input.data,
    p_pix_destino: input.pixDestino,
    p_observacao: input.observacao,
    p_motivo: input.motivo,
  })
  if (error) throw new Error(error.message)
}

export async function corrigirPagamentoFornecedor(input: {
  id: string
  valor: number
  forma: string
  data: string
  observacao: string
  motivo: string
}) {
  const { error } = await supabase.rpc('corrigir_pagamento_fornecedor', {
    p_pagamento: input.id,
    p_valor: input.valor,
    p_tipo: input.forma,
    p_data: input.data,
    p_observacao: input.observacao,
    p_motivo: input.motivo,
  })
  if (error) throw new Error(error.message)
}

export { moeda, dataHora }
