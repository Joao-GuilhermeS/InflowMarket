import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  Copy,
  Minus,
  Package,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useCarrinho } from '../hooks/useCarrinho'
import type { ItemCarrinho } from '../hooks/useCarrinho'
import type { Cliente } from '../services/ClienteService'
import type { Produto } from '../services/ProdutoService'
import { carregarCatalogoPDV } from '../offline/catalogService'
import type { LojaLocal } from '../offline/catalog'
import { useRascunhoPDV } from '../offline/useRascunhoPDV'
import { offlineDb, type VendaLocalPayload } from '../offline/database'
import { filaAlterada } from '../offline/sync'
import { ReciboLocal, type DadosReciboLocal } from '../offline/ReciboLocal'
import { FilaLocal } from '../offline/FilaLocal'
import { useFilaLocal } from '../offline/useFilaLocal'
import {
  buscarUltimoPreco,
} from '../services/VendaService'
import type { Vendedor } from '../services/VendaService'
import { generatePixPayload } from '../utils/pix'

type FormaPagamento = 'DINHEIRO' | 'CARTAO' | 'PIX'
type ValoresPagamentoComposto = Record<FormaPagamento, string>
type CampoRapido = 'quantidade' | 'preco_unitario'

const formasPagamento: { value: FormaPagamento; label: string }[] = [
  { value: 'DINHEIRO', label: 'Dinheiro' },
  { value: 'CARTAO', label: 'Cartão' },
  { value: 'PIX', label: 'Pix' },
]

const moeda = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

function formatarMoeda(valor: number) {
  return moeda.format(valor)
}

function lerCentavos(valor: string): number | null {
  if (!valor.trim()) return null
  const numero = Number(valor.replace(',', '.'))
  if (!Number.isFinite(numero) || numero < 0) return null
  const centavos = Math.round(numero * 100)
  return Math.abs(numero * 100 - centavos) < 0.000001 ? centavos : null
}

function normalizarTexto(valor: string) {
  return valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function clienteBalcao(cliente: Cliente) {
  return cliente.is_balcao === true
}

function dataVencimento(dias: number) {
  const data = new Date()
  data.setDate(data.getDate() + dias)
  return new Intl.DateTimeFormat('pt-BR').format(data)
}

function PDV() {
  const { usuario, acessoOffline } = useAuth()
  const navigate = useNavigate()
  const {
    itens,
    total,
    quantidadeTotal,
    adicionarProduto,
    definirQuantidade,
    definirPreco,
    removerProduto,
    limpar,
    restaurar,
  } = useCarrinho()

  const [clientes, setClientes] = useState<Cliente[]>([])
  const [produtos, setProdutos] = useState<Produto[]>([])
  const [vendedores, setVendedores] = useState<Vendedor[]>([])
  const [catalogoLocalEm, setCatalogoLocalEm] = useState<string | null>(null)
  const [cacheIndisponivel, setCacheIndisponivel] = useState(false)
  const [loja, setLoja] = useState<LojaLocal | null>(null)
  const [catalogoBaseEm, setCatalogoBaseEm] = useState('')
  const [catalogoScope, setCatalogoScope] = useState('')
  const [clienteId, setClienteId] = useState('')
  const [vendedorId, setVendedorId] = useState('')
  const [buscaCliente, setBuscaCliente] = useState('')
  const [buscaProduto, setBuscaProduto] = useState('')
  const [tipoVenda, setTipoVenda] = useState<'AVISTA' | 'PRAZO'>('AVISTA')
  const [formaPagamento, setFormaPagamento] =
    useState<FormaPagamento>('DINHEIRO')
  const [pagamentoComposto, setPagamentoComposto] = useState(false)
  const [formasPagamentoCompostas, setFormasPagamentoCompostas] =
    useState<FormaPagamento[]>(['DINHEIRO'])
  const [valoresPagamentoCompostos, setValoresPagamentoCompostos] =
    useState<ValoresPagamentoComposto>({ DINHEIRO: '', CARTAO: '', PIX: '' })
  const [pixContaId, setPixContaId] = useState('')
  const [pixTxid, setPixTxid] = useState(() => `PDV${crypto.randomUUID().replace(/-/g, '').slice(0, 22)}`)
  const [prazoDias, setPrazoDias] = useState(7)
  const [carregando, setCarregando] = useState(true)
  const [recarregarDados, setRecarregarDados] = useState(0)
  const [finalizando, setFinalizando] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [clienteAberto, setClienteAberto] = useState(false)
  const [produtoAberto, setProdutoAberto] = useState(false)
  const [consultandoPreco, setConsultandoPreco] = useState(false)
  const consultaPreco = useRef<AbortController | null>(null)
  const [vendaConcluida, setVendaConcluida] = useState<{
    id: string; data: string; recibo: DadosReciboLocal; serverId?: string; conflito?: string
  } | null>(null)
  const [alvoRapido, setAlvoRapido] = useState<{
    item: ItemCarrinho
    campo: CampoRapido
    texto: string
  } | null>(null)
  const finalizandoRef = useRef(false)
  const buscaProdutoRef = useRef<HTMLInputElement>(null)
  const tenantId = usuario?.tenant_id
  const usuarioId = usuario?.id
  const contasPix = loja?.contas_pix ?? []
  const contaPixSelecionada = contasPix.find(conta => conta.id === pixContaId)
  const pixEmComposto = pagamentoComposto && formasPagamentoCompostas.includes('PIX')
  const valorPixCentavos = lerCentavos(valoresPagamentoCompostos.PIX) ?? 0
  const valorPix = pixEmComposto ? valorPixCentavos / 100 : total
  const pixQr = useMemo(() => {
    const pixAtivo = pagamentoComposto
      ? formasPagamentoCompostas.includes('PIX')
      : formaPagamento === 'PIX'
    const valor = pagamentoComposto ? valorPix : total
    if (!pixAtivo || !contaPixSelecionada || valor <= 0) return { payload: '', erro: '' }
    try {
      return {
        payload: generatePixPayload({
          pixKey: contaPixSelecionada.pix_key,
          receiverName: contaPixSelecionada.pix_receiver_name,
          city: contaPixSelecionada.pix_city,
          amount: valor,
          txid: pixTxid,
        }),
        erro: '',
      }
    } catch (error) {
      return {
        payload: '',
        erro: error instanceof Error ? error.message : 'Não foi possível gerar o QR Code Pix.',
      }
    }
  }, [formaPagamento, pagamentoComposto, formasPagamentoCompostas, valorPix, contaPixSelecionada, total, pixTxid])
  const pagamentosCompostos = formasPagamento
    .filter(forma => formasPagamentoCompostas.includes(forma.value))
    .map(forma => ({
      forma: forma.value,
      valorCentavos: lerCentavos(valoresPagamentoCompostos[forma.value]),
    }))
  const somaCompostaCentavos = pagamentosCompostos.reduce(
    (soma, pagamento) => soma + (pagamento.valorCentavos ?? 0), 0,
  )
  const totalCentavos = Math.round(total * 100)
  const pagamentoCompostoValido = pagamentosCompostos.length >= 2
    && pagamentosCompostos.every(pagamento =>
      pagamento.valorCentavos !== null && pagamento.valorCentavos > 0,
    )
    && somaCompostaCentavos === totalCentavos
  const exigeConfirmacao = pagamentoComposto
    ? pagamentosCompostos.some(pagamento => pagamento.forma !== 'DINHEIRO')
    : formaPagamento !== 'DINHEIRO'
  const usaPixAtivo = pagamentoComposto
    ? formasPagamentoCompostas.includes('PIX')
    : formaPagamento === 'PIX'
  const scope = tenantId && usuarioId ? { tenantId, userId: usuarioId } : undefined
  const vendasLocais = useFilaLocal(scope)
  const produtosEstimados = useMemo(() => {
    const saidas = new Map<string, number>()
    for (const venda of vendasLocais) {
      if (venda.status === 'synced' && venda.confirmedAt && venda.confirmedAt <= catalogoBaseEm) continue
      for (const item of venda.payload.p_itens) {
        saidas.set(item.produto_id, (saidas.get(item.produto_id) ?? 0) + item.quantidade)
      }
    }
    return produtos.map(p => ({ ...p, quantidade_estoque: Number(p.quantidade_estoque) - (saidas.get(p.id) ?? 0) }))
  }, [produtos, vendasLocais, catalogoBaseEm])
  const rascunho = useRascunhoPDV(
    tenantId && usuarioId && catalogoScope === `${tenantId}:${usuarioId}`
      ? { tenantId, userId: usuarioId } : undefined,
    {
      itens, clienteId, vendedorId, tipoVenda, formaPagamento, pixContaId,
      pagamentoComposto, formasPagamentoCompostas, valoresPagamentoCompostos, prazoDias,
    },
    draft => {
      restaurar(draft.itens)
      setClienteId(draft.clienteId)
      setBuscaCliente(clientes.find(c => c.id === draft.clienteId)?.nome ?? '')
      setVendedorId(draft.vendedorId)
      setTipoVenda(draft.tipoVenda); setFormaPagamento(draft.formaPagamento)
      setPagamentoComposto(draft.pagamentoComposto ?? false)
      setFormasPagamentoCompostas(draft.formasPagamentoCompostas ?? ['DINHEIRO'])
      setValoresPagamentoCompostos(draft.valoresPagamentoCompostos ?? { DINHEIRO: '', CARTAO: '', PIX: '' })
      if (draft.pixContaId) setPixContaId(draft.pixContaId)
      setPrazoDias(draft.prazoDias)
    },
  )

  const dadosPagamento = JSON.stringify([
    tenantId, usuarioId, clienteId, vendedorId, tipoVenda, formaPagamento, pixContaId,
    pagamentoComposto, formasPagamentoCompostas, valoresPagamentoCompostos, prazoDias, total,
    itens.map(item => [item.produto.id, item.quantidade, item.preco_unitario]),
  ])
  const [confirmacao, setConfirmacao] = useState({ dados: dadosPagamento, confirmada: false })
  if (confirmacao.dados !== dadosPagamento) {
    setConfirmacao({ dados: dadosPagamento, confirmada: false })
  }
  const pagamentoConfirmado = confirmacao.dados === dadosPagamento && confirmacao.confirmada
  function setPagamentoConfirmado(confirmada: boolean) {
    setConfirmacao({ dados: dadosPagamento, confirmada })
  }

  async function copiarCodigoPix() {
    try {
      if (!navigator.clipboard) throw new Error('Área de transferência indisponível.')
      await navigator.clipboard.writeText(pixQr.payload)
      setAviso('Código Pix copiado.')
      setErro('')
    } catch {
      setErro('Não foi possível copiar o código Pix neste dispositivo.')
    }
  }

  useEffect(() => {
    if (!vendaConcluida?.id) return
    const id = vendaConcluida.id
    let active = true
    const atualizar = () => {
      void offlineDb.vendas.get(id).then(venda => {
        if (!active || !venda) return
        if (venda.status === 'synced' || venda.status === 'conflict') {
          setVendaConcluida(atual => atual?.id === id ? {
            ...atual, serverId: venda.serverId, conflito: venda.status === 'conflict' ? venda.lastError : undefined,
          } : atual)
        }
      }).catch(error => console.error('Falha ao consultar venda local.', error))
    }
    atualizar()
    window.addEventListener(filaAlterada, atualizar)
    return () => { active = false; window.removeEventListener(filaAlterada, atualizar) }
  }, [vendaConcluida?.id])

  useEffect(() => () => { consultaPreco.current?.abort() }, [tenantId])

  useEffect(() => {
    if (!tenantId || !usuarioId) return

    let ativo = true

    async function carregarDados(tenantId: string, usuarioId: string) {
      try {
        const { catalogo, origem, cacheGravado } = await carregarCatalogoPDV({ tenantId, userId: usuarioId })
        if (!ativo) return
        const { clientes: clientesData, produtos: produtosData, vendedores: vendedoresData } = catalogo
        setCatalogoLocalEm(origem === 'local' ? catalogo.updatedAt : null)
        setCacheIndisponivel(!cacheGravado)
        setLoja(catalogo.loja)
        const contasPixLoja = catalogo.loja.contas_pix ?? []
        const contaPadrao = contasPixLoja.find(conta => conta.ativo)?.id ?? ''
        setPixContaId(atual => contasPixLoja.some(conta => conta.id === atual && conta.ativo) ? atual : contaPadrao)
        setCatalogoBaseEm(catalogo.updatedAt)
        setCatalogoScope(`${tenantId}:${usuarioId}`)

        const clientesAtivos = clientesData.filter(
          (cliente) => cliente.ativo && cliente.tenant_id === tenantId,
        )
        const produtosAtivos = produtosData.filter(
          (produto) => produto.ativo && produto.tenant_id === tenantId,
        )

        setClientes(clientesAtivos)
        setProdutos(produtosAtivos)
        const vendedoresPermitidos = usuario?.perfil === 'VENDEDOR'
          ? vendedoresData.filter(vendedor => vendedor.id === usuarioId)
          : vendedoresData
        setVendedores(vendedoresPermitidos)
        setErro('')

        const balcao = clientesAtivos.find(clienteBalcao)
        const clienteInicial = balcao
        if (clienteInicial) {
          setClienteId(clienteInicial.id)
          setBuscaCliente(clienteInicial.nome)
        }

        const vendedorInicial =
          vendedoresPermitidos.find((vendedor) => vendedor.id === usuarioId) ??
          vendedoresPermitidos[0]
        if (vendedorInicial) setVendedorId(vendedorInicial.id)
      } catch (error) {
        if (!ativo) return
        setErro(
          error instanceof Error
            ? error.message
            : 'Não foi possível carregar os dados do PDV.',
        )
      } finally {
        if (ativo) setCarregando(false)
      }
    }

    void carregarDados(tenantId, usuarioId)
    return () => {
      ativo = false
    }
  }, [recarregarDados, tenantId, usuarioId, usuario?.perfil])

  const clienteSelecionado = useMemo(
    () => clientes.find((cliente) => cliente.id === clienteId) ?? null,
    [clientes, clienteId],
  )

  const ehBalcao = clienteSelecionado
    ? clienteBalcao(clienteSelecionado)
    : false

  const clientesFiltrados = useMemo(() => {
    // A selected name is a display value, not a new search query.
    const consulta = clienteId ? '' : normalizarTexto(buscaCliente.trim())
    if (!consulta) return clientes

    return clientes
      .filter((cliente) => normalizarTexto(cliente.nome).includes(consulta))
  }, [buscaCliente, clienteId, clientes])

  const produtosFiltrados = useMemo(() => {
    const consulta = normalizarTexto(buscaProduto.trim())
    if (!consulta) return []

    return produtosEstimados
      .filter((produto) => normalizarTexto(produto.nome).includes(consulta))
      .slice(0, 8)
  }, [buscaProduto, produtosEstimados])

  useEffect(() => {
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'F2') {
        event.preventDefault()
        buscaProdutoRef.current?.focus()
      }

      if (event.key === 'Escape') {
        if (vendaConcluida) {
          handleNovaVenda()
        }
        setClienteAberto(false)
        setProdutoAberto(false)
      }

      if (event.key === 'Enter' && event.ctrlKey) {
        event.preventDefault()
        void handleFinalizar()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  })

  async function handleAdicionarProduto(produto: Produto) {
    if (!tenantId || consultaPreco.current || finalizandoRef.current || vendaConcluida) return
    if (itens.some(item => item.produto.id === produto.id)) {
      adicionarProduto(produto)
      setBuscaProduto(''); setProdutoAberto(false)
      return
    }
    if (acessoOffline || catalogoLocalEm || !navigator.onLine) {
      adicionarProduto(produto)
      setBuscaProduto(''); setProdutoAberto(false)
      setAviso('Sem consulta de preço. Informe o preço da venda.')
      return
    }
    const controller = new AbortController()
    consultaPreco.current = controller; setConsultandoPreco(true)
    try {
      const preco = await buscarUltimoPreco(produto.id, tenantId, AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
      if (controller.signal.aborted) return
      adicionarProduto(produto, preco ?? 0)
      setBuscaProduto(''); setProdutoAberto(false)
      setAviso(preco === null ? `${produto.nome} sem preço anterior. Informe o preço da venda.` : `${produto.nome}: último preço sugerido ${formatarMoeda(preco)}. Você pode alterá-lo.`)
    } catch (error) {
      if (controller.signal.aborted) return
      adicionarProduto(produto)
      setBuscaProduto(''); setProdutoAberto(false)
      setAviso(error instanceof Error ? error.message : 'Informe o preço manualmente.')
    } finally {
      if (consultaPreco.current === controller) { consultaPreco.current = null; setConsultandoPreco(false) }
    }
  }

  function handleBuscaProdutoKeyDown(
    event: KeyboardEvent<HTMLInputElement>,
  ) {
    if (event.key !== 'Enter') return
    event.preventDefault()

    const consulta = normalizarTexto(buscaProduto.trim())
    const exato = produtosEstimados.find(
      (produto) => normalizarTexto(produto.nome) === consulta,
    )
    const produto = exato ?? produtosFiltrados[0]
    if (produto) handleAdicionarProduto(produto)
  }

  function handleSelecionarCliente(cliente: Cliente) {
    setClienteId(cliente.id)
    setBuscaCliente(cliente.nome)
    setClienteAberto(false)

    if (clienteBalcao(cliente) && tipoVenda === 'PRAZO') {
      setTipoVenda('AVISTA')
      setPrazoDias(7)
      setAviso('Cliente Balcão: a venda foi alterada para à vista')
      window.setTimeout(() => setAviso(''), 3000)
    }
  }

  function handleSelecionarTipo(tipo: 'AVISTA' | 'PRAZO') {
    if (tipo === 'PRAZO' && ehBalcao) return
    setTipoVenda(tipo)
    if (tipo === 'PRAZO') setPagamentoComposto(false)
  }

  function handleQuantidade(item: ItemCarrinho, valor: string) {
    const quantidade = Number(valor.replace(',', '.'))
    setAlvoRapido({ item, campo: 'quantidade', texto: valor })
    if (Number.isFinite(quantidade) && quantidade > 0) {
      definirQuantidade(item.produto.id, quantidade)
    }
  }

  function handlePreco(item: ItemCarrinho, valor: string) {
    const preco = Number(valor.replace(',', '.'))
    setAlvoRapido({ item, campo: 'preco_unitario', texto: valor })
    if (Number.isFinite(preco) && preco >= 0) {
      definirPreco(item.produto.id, preco)
    }
  }

  function handleTecladoRapido(tecla: string) {
    if (!alvoRapido) return

    const texto =
      tecla === 'apagar'
        ? alvoRapido.texto.slice(0, -1)
        : tecla === ','
          ? alvoRapido.texto.includes(',') || alvoRapido.texto.includes('.')
            ? alvoRapido.texto
            : `${alvoRapido.texto},`
          : `${alvoRapido.texto}${tecla}`

    setAlvoRapido({ ...alvoRapido, texto })
    const valor = Number(texto.replace(',', '.'))
    if (!Number.isFinite(valor)) return

    if (alvoRapido.campo === 'quantidade' && valor > 0) {
      definirQuantidade(alvoRapido.item.produto.id, valor)
    } else if (alvoRapido.campo === 'preco_unitario' && valor >= 0) {
      definirPreco(alvoRapido.item.produto.id, valor)
    }
  }

  async function handleFinalizar() {
    if (consultaPreco.current) return
    if (finalizandoRef.current || vendaConcluida) return

    if (!tenantId) {
      setErro('Seu usuário não está vinculado a uma loja.')
      return
    }
    if (!rascunho.pronto) {
      setErro('O armazenamento local ainda não está pronto.')
      return
    }
    if ((acessoOffline || catalogoLocalEm || !navigator.onLine) && loja?.politica_estoque !== 'PERMITIR') {
      setErro('A política de estoque desta loja exige validação online.')
      return
    }
    if (tipoVenda === 'AVISTA' && pagamentoComposto && !pagamentoCompostoValido) {
      setErro(`A soma dos métodos deve ser exatamente ${formatarMoeda(total)}; confira os valores informados.`)
      return
    }
    if (tipoVenda === 'AVISTA' && usaPixAtivo && !contaPixSelecionada) {
      setErro('Cadastre ou selecione uma conta Pix ativa para esta loja.')
      return
    }
    if (tipoVenda === 'AVISTA' && usaPixAtivo && !pixQr.payload) {
      setErro(pixQr.erro || 'Não foi possível gerar o QR Code Pix desta venda.')
      return
    }
    if (tipoVenda === 'AVISTA' && exigeConfirmacao && !pagamentoConfirmado) {
      setErro('Confirme o recebimento dos métodos que não são em dinheiro.')
      return
    }

    if (!clienteSelecionado) {
      setErro('Selecione um cliente para a venda.')
      return
    }

    if (!vendedorId) {
      setErro('Selecione um vendedor.')
      return
    }

    if (itens.length === 0) {
      setErro('Adicione pelo menos um produto ao carrinho.')
      return
    }

    if (itens.some((item) => item.preco_unitario <= 0)) {
      setErro('Informe um preço maior que zero para cada produto.')
      return
    }

    if (itens.some((item) => item.quantidade <= 0)) {
      setErro('Informe uma quantidade válida para cada produto.')
      return
    }

    if (total <= 0) {
      setErro('O valor total da venda deve ser maior que zero.')
      return
    }

    try {
      setErro('')
      finalizandoRef.current = true
      setFinalizando(true)
      const recibo: DadosReciboLocal = {
        loja: loja?.nome ?? 'Loja', cliente: clienteSelecionado.nome,
        vendedor: vendedores.find(v => v.id === vendedorId)?.nome ?? '',
        tipo: tipoVenda, pagamento: pagamentoComposto ? 'COMPOSTO' : formaPagamento,
        pagamentos: pagamentoComposto
          ? pagamentosCompostos.map(pagamento => ({
              forma: formasPagamento.find(opcao => opcao.value === pagamento.forma)?.label ?? pagamento.forma,
              valor: (pagamento.valorCentavos ?? 0) / 100,
            }))
          : undefined,
        pixContaNome: usaPixAtivo ? contaPixSelecionada?.nome : undefined,
        prazo: tipoVenda === 'PRAZO' ? prazoDias : null, total,
        itens: itens.map(i => ({
          nome: i.produto.nome, unidade: i.produto.unidade,
          quantidade: i.quantidade, preco: i.preco_unitario,
        })),
      }
      const formasSelecionadas = pagamentosCompostos.map(pagamento => pagamento.forma)
      const formaPrincipal = pagamentoComposto ? formasSelecionadas[0] ?? formaPagamento : formaPagamento
      const payload: VendaLocalPayload = {
        p_chave: '',
        p_tenant_id: tenantId,
        p_cliente_id: clienteSelecionado.id,
        p_vendedor_id: vendedorId,
        p_tipo: tipoVenda,
        p_forma: tipoVenda === 'AVISTA' ? formaPrincipal : null,
        p_prazo: tipoVenda === 'PRAZO' ? prazoDias : null,
        p_pix_conta_id: tipoVenda === 'AVISTA' && usaPixAtivo ? pixContaId : null,
        p_itens: itens.map(i => ({
          produto_id: i.produto.id, quantidade: i.quantidade, preco: i.preco_unitario,
        })),
        ...(tipoVenda === 'AVISTA' && pagamentoComposto
          ? {
              p_pagamentos: pagamentosCompostos.map(pagamento => ({
                forma: pagamento.forma,
                valor: (pagamento.valorCentavos ?? 0) / 100,
              })),
            }
          : {}),
      }
      const venda = await rascunho.enfileirar({
        ...payload,
      }, recibo)
      setVendaConcluida({ id: venda.id, data: venda.occurredAt, recibo })
      window.dispatchEvent(new Event(filaAlterada))
    } catch (error) {
      setErro(
        error instanceof Error
          ? error.message
          : 'Não foi possível finalizar a venda.',
      )
    } finally {
      finalizandoRef.current = false
      setFinalizando(false)
    }
  }

  function handleNovaVenda() {
    rascunho.novaVenda()
    consultaPreco.current?.abort(); consultaPreco.current = null; setConsultandoPreco(false)
    limpar()
    setPagamentoComposto(false)
    setFormasPagamentoCompostas(['DINHEIRO'])
    setValoresPagamentoCompostos({ DINHEIRO: '', CARTAO: '', PIX: '' })
    setVendaConcluida(null)
    setErro('')
    setFormaPagamento('DINHEIRO')
    setPixContaId(contasPix.find(conta => conta.ativo)?.id ?? '')
    setPixTxid(`PDV${crypto.randomUUID().replace(/-/g, '').slice(0, 22)}`)
    setPagamentoConfirmado(false)
    setTipoVenda('AVISTA')
    setPrazoDias(7)
    const balcao = clientes.find(clienteBalcao)
    const inicial = balcao
    setClienteId(inicial?.id ?? '')
    setBuscaCliente(inicial?.nome ?? '')
    setAlvoRapido(null)
    buscaProdutoRef.current?.focus()
  }

  if (!tenantId) {
    return (
      <section className="pdv-page">
        <div className="page-heading">
          <div>
            <div className="eyebrow">OPERAÇÃO DE CAIXA</div>
            <h1>Nova venda</h1>
          </div>
        </div>
        <div className="alert alert--error" role="alert">
          <AlertTriangle size={18} />
          Seu usuário não está vinculado a uma loja e não pode vender.
        </div>
      </section>
    )
  }

  if (carregando || (catalogoScope === `${tenantId}:${usuarioId}` && !rascunho.pronto && !rascunho.erro)) {
    return (
      <div className="pdv-loading">
        <span className="loading-spinner" aria-hidden="true" />
        <span>Preparando o caixa...</span>
      </div>
    )
  }

  function handleRetry() {
    setErro('')
    setCarregando(true)
    setRecarregarDados((valor) => valor + 1)
  }

  return (
    <section className="pdv-page">
      <div className="page-heading pdv-heading">
        <div>
          <div className="eyebrow">OPERAÇÃO DE CAIXA</div>
          <h1>Nova venda</h1>
          <p>Atenda rápido, confira o carrinho e finalize em poucos toques.</p>
        </div>
        <div className="pdv-shortcut">
          <span>Atalho de busca</span>
          <kbd>F2</kbd>
        </div>
      </div>

      {erro && (
        <div className="alert alert--error" role="alert">
          <AlertTriangle size={18} />
          <span>{erro}</span>
          {erro.includes('Não foi possível carregar') && (
            <button className="alert-action" onClick={handleRetry}>
              Tentar novamente
            </button>
          )}
        </div>
      )}

      {aviso && (
        <div className="toast-message" role="status">
          <CheckCircle2 size={18} />
          {aviso}
        </div>
      )}

      {catalogoLocalEm && (
        <div className="alert alert--warning" role="status">
          <AlertTriangle size={18} />
          Catálogo local de {new Date(catalogoLocalEm).toLocaleString('pt-BR')}. As vendas serão sincronizadas quando houver conexão.
        </div>
      )}
      {cacheIndisponivel && <div className="alert alert--warning" role="alert">
        Não foi possível preparar o catálogo offline neste dispositivo.
      </div>}
      {rascunho.erro && <div className="alert alert--error" role="alert">{rascunho.erro}</div>}
      {scope && <FilaLocal scope={scope} sales={vendasLocais} acessoOffline={acessoOffline || Boolean(catalogoLocalEm)} />}

      {clientes.length === 0 && !erro && (
        <div className="alert alert--warning" role="status">
          <AlertTriangle size={18} />
          A conta de balcão ainda não está disponível. Atualize o catálogo da loja.
        </div>
      )}

      {produtos.length === 0 && !erro && (
        <div className="alert alert--warning" role="status">
          <Package size={18} />
          Não há produtos ativos nesta loja.
        </div>
      )}

      {vendedores.length === 0 && !erro && (
        <div className="alert alert--warning" role="status">
          <UserRound size={18} />
          Não há vendedores ativos associados a esta loja.
        </div>
      )}

      <div className="pdv-layout">
        <div className="pdv-main-column">
          <section className="pdv-card pdv-sale-details">
            <div className="card-title-row">
              <span className="section-icon">
                <UserRound size={17} />
              </span>
              <div>
                <h2>Atendimento</h2>
                <p>Cliente e vendedor desta venda</p>
              </div>
            </div>

            <div className="sale-details-grid">
              <div className="field-group customer-field">
                <label htmlFor="cliente-busca">Cliente</label>
                <div className="autocomplete-wrap" onBlur={event => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setClienteAberto(false)
                }}>
                  <div className="input-with-icon">
                    <UserRound size={17} />
                    <input
                      autoComplete="off"
                      id="cliente-busca"
                      onChange={(event) => {
                        setBuscaCliente(event.currentTarget.value)
                        setClienteId('')
                        setClienteAberto(true)
                      }}
                      onFocus={event => { setClienteAberto(true); if (clienteId) event.currentTarget.select() }}
                      onClick={() => setClienteAberto(true)}
                      placeholder="Buscar cliente..."
                      value={buscaCliente}
                    />
                    <button type="button" className="customer-picker-toggle" aria-label="Selecionar cliente" aria-expanded={clienteAberto} aria-controls="clientes-disponiveis" onMouseDown={event => event.preventDefault()} onClick={() => setClienteAberto(aberto => !aberto)}><ChevronDown size={16} /></button>
                  </div>
                  {clienteAberto && clientesFiltrados.length > 0 && (
                    <div className="autocomplete-list" id="clientes-disponiveis" role="group" aria-label="Clientes disponíveis">
                      {clientesFiltrados.map((cliente) => (
                        <button
                          key={cliente.id}
                          className="autocomplete-option"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => handleSelecionarCliente(cliente)}
                        >
                          <span>{cliente.nome}</span>
                          <span>
                            {clienteBalcao(cliente) ? 'BALCÃO' : 'CLIENTE'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  {clienteAberto && clientesFiltrados.length === 0 && <div className="autocomplete-list" id="clientes-disponiveis" role="status"><p className="customer-picker-empty">Nenhum cliente encontrado.</p></div>}
                </div>
                {ehBalcao && (
                  <span className="field-hint field-hint--accent">
                    À vista obrigatório para cliente Balcão
                  </span>
                )}
              </div>

              <div className="field-group">
                <label htmlFor="vendedor">Vendedor</label>
                <select
                  id="vendedor"
                  onChange={(event) => setVendedorId(event.currentTarget.value)}
                  value={vendedorId}
                >
                  <option value="">Selecione o vendedor</option>
                  {vendedores.map((vendedor) => (
                    <option key={vendedor.id} value={vendedor.id}>
                      {vendedor.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="pdv-card product-search-card">
            <div className="card-title-row">
              <span className="section-icon">
                <Search size={17} />
              </span>
              <div>
                <h2>Adicionar produtos</h2>
                <p>Pesquise pelo nome do produto</p>
              </div>
            </div>

            <div className="product-search-wrap" onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) setProdutoAberto(false)
            }}>
              <Search className="product-search-icon" size={20} />
              <input
                autoComplete="off"
                id="busca-produto"
                onChange={(event) => {
                  setBuscaProduto(event.currentTarget.value)
                  setProdutoAberto(true)
                }}
                onFocus={() => setProdutoAberto(true)}
                onClick={() => setProdutoAberto(true)}
                onKeyDown={handleBuscaProdutoKeyDown}
                placeholder="Digite o nome do produto..."
                ref={buscaProdutoRef}
                value={buscaProduto}
              />
              <kbd>F2</kbd>
              {produtoAberto && produtosFiltrados.length > 0 && (
                <div className="product-results">
                  {produtosFiltrados.map((produto) => (
                    <button
                      key={produto.id}
                      className="product-result"
                      disabled={consultandoPreco}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => handleAdicionarProduto(produto)}
                    >
                      <span className="product-result-icon">
                        <Package size={17} />
                      </span>
                      <span className="product-result-copy">
                        <strong>{produto.nome}</strong>
                        <small>
                          Estoque: {Number(produto.quantidade_estoque)}{' '}
                          {produto.unidade}
                        </small>
                      </span>
                      <span
                        className={
                          Number(produto.quantidade_estoque) <= 0
                            ? 'stock-badge stock-badge--out'
                            : 'stock-badge'
                        }
                      >
                        {Number(produto.quantidade_estoque) <= 0
                          ? 'Sem estoque'
                          : `${produto.unidade}`}
                      </span>
                      <Plus size={18} />
                    </button>
                  ))}
                </div>
              )}
              {consultandoPreco && <p className="field-hint" role="status">Buscando o último preço do produto…</p>}
              {produtoAberto &&
                buscaProduto.trim() &&
                produtosFiltrados.length === 0 && (
                  <div className="product-results-empty">
                    Nenhum produto encontrado.
                  </div>
                )}
            </div>
          </section>

          <section className="pdv-card cart-card">
            <div className="card-title-row cart-title-row">
              <span className="section-icon">
                <ShoppingCart size={17} />
              </span>
              <div>
                <h2>Carrinho</h2>
                <p>
                  {itens.length} {itens.length === 1 ? 'produto' : 'produtos'}{' '}
                  · {quantidadeTotal} itens
                </p>
              </div>
              {itens.length > 0 && (
                <button
                  className="clear-cart-button"
                  disabled={consultandoPreco || finalizando}
                  onClick={limpar}
                  type="button"
                >
                  <Trash2 size={15} />
                  Limpar
                </button>
              )}
            </div>

            {itens.length === 0 ? (
              <div className="empty-cart">
                <span className="empty-cart-icon">
                  <ShoppingCart size={24} />
                </span>
                <strong>Seu carrinho está vazio</strong>
                <span>Busque um produto acima para começar a venda.</span>
              </div>
            ) : (
              <>
                <div className="cart-table-wrap">
                  <table className="cart-table">
                    <thead>
                      <tr>
                        <th>Produto</th>
                        <th>Quantidade</th>
                        <th>Preço unitário</th>
                        <th>Subtotal</th>
                        <th aria-label="Remover" />
                      </tr>
                    </thead>
                    <tbody>
                      {itens.map((item) => {
                        const estoque = Number(
                          item.produto.quantidade_estoque,
                        )
                        const estoqueInsuficiente =
                          estoque < 0 || item.quantidade > estoque

                        return (
                          <tr key={item.produto.id}>
                            <td>
                              <div className="cart-product">
                                <strong>{item.produto.nome}</strong>
                                <span>
                                  {item.produto.unidade}
                                  {estoqueInsuficiente && (
                                    <span
                                      className="stock-warning"
                                      title={`Estoque disponível: ${estoque} ${item.produto.unidade}. A política da loja será validada ao finalizar.`}
                                    >
                                      <AlertTriangle size={13} />
                                      Estoque insuficiente
                                    </span>
                                  )}
                                </span>
                              </div>
                            </td>
                            <td>
                              <div className="quantity-control">
                                <button
                                  aria-label={`Diminuir quantidade de ${item.produto.nome}`}
                                  onClick={() =>
                                    definirQuantidade(
                                      item.produto.id,
                                      Math.max(
                                        0.001,
                                        Number(
                                          (
                                            item.quantidade -
                                            (item.produto.unidade === 'UN'
                                              ? 1
                                              : 0.25)
                                          ).toFixed(3),
                                        ),
                                      ),
                                    )
                                  }
                                  type="button"
                                >
                                  <Minus size={14} />
                                </button>
                                <input
                                  aria-label={`Quantidade de ${item.produto.nome}`}
                                  inputMode="decimal"
                                  onChange={(event) =>
                                    handleQuantidade(
                                      item,
                                      event.currentTarget.value,
                                    )
                                  }
                                  onFocus={() =>
                                    setAlvoRapido({
                                      item,
                                      campo: 'quantidade',
                                      texto: String(item.quantidade),
                                    })
                                  }
                                  type="number"
                                  min="0.001"
                                  step={item.produto.unidade === 'UN' ? 1 : 0.001}
                                  value={item.quantidade}
                                />
                                <button
                                  aria-label={`Aumentar quantidade de ${item.produto.nome}`}
                                  onClick={() =>
                                    definirQuantidade(
                                      item.produto.id,
                                      Number(
                                        (
                                          item.quantidade +
                                          (item.produto.unidade === 'UN'
                                            ? 1
                                            : 0.25)
                                        ).toFixed(3),
                                      ),
                                    )
                                  }
                                  type="button"
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                            </td>
                            <td>
                              <div className="price-input-wrap">
                                <span>R$</span>
                                <input
                                  aria-label={`Preço unitário de ${item.produto.nome}`}
                                  inputMode="decimal"
                                  min="0"
                                  onChange={(event) =>
                                    handlePreco(item, event.currentTarget.value)
                                  }
                                  onFocus={() =>
                                    setAlvoRapido({
                                      item,
                                      campo: 'preco_unitario',
                                      texto: String(item.preco_unitario),
                                    })
                                  }
                                  type="number"
                                  step="0.01"
                                  value={item.preco_unitario}
                                />
                              </div>
                              {item.preco_unitario === 0 && (
                                <span className="price-hint">
                                  Informe o preço
                                </span>
                              )}
                            </td>
                            <td className="cart-subtotal">
                              {formatarMoeda(
                                item.quantidade * item.preco_unitario,
                              )}
                            </td>
                            <td>
                              <button
                                aria-label={`Remover ${item.produto.nome}`}
                                className="remove-item-button"
                                onClick={() =>
                                  removerProduto(item.produto.id)
                                }
                                type="button"
                              >
                                <X size={17} />
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="touch-keypad" aria-label="Teclado numérico">
                  <div className="touch-keypad-label">
                    {alvoRapido
                      ? `Editando ${alvoRapido.campo === 'quantidade' ? 'quantidade' : 'preço'} · ${alvoRapido.item.produto.nome}`
                      : 'Toque em quantidade ou preço para editar'}
                  </div>
                  <div className="touch-keypad-keys">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'apagar'].map(
                      (tecla) => (
                        <button
                          key={tecla}
                          onClick={() => handleTecladoRapido(tecla)}
                          onMouseDown={(event) => event.preventDefault()}
                          type="button"
                        >
                          {tecla === 'apagar' ? <X size={17} /> : tecla}
                        </button>
                      ),
                    )}
                  </div>
                </div>
              </>
            )}
          </section>
        </div>

        <aside className="pdv-checkout">
          <section className="pdv-card checkout-card">
            <div className="checkout-header">
              <span className="checkout-header-icon">
                <CircleDollarSign size={19} />
              </span>
              <div>
                <h2>Fechamento</h2>
                <p>Revise e conclua a venda</p>
              </div>
            </div>

            <div className="checkout-total">
              <span>Total da venda</span>
              <strong>{formatarMoeda(total)}</strong>
              <small>
                {quantidadeTotal} {quantidadeTotal === 1 ? 'item' : 'itens'}
              </small>
            </div>

            <div className="field-group">
              <label>Tipo de venda</label>
              <div className="sale-type-options">
                <button
                  className={
                    tipoVenda === 'AVISTA'
                      ? 'sale-type-option sale-type-option--selected'
                      : 'sale-type-option'
                  }
                  onClick={() => handleSelecionarTipo('AVISTA')}
                  type="button"
                >
                  <CheckCircle2 size={17} />
                  <span>
                    <strong>À vista</strong>
                    <small>Pagamento agora</small>
                  </span>
                </button>
                <button
                  className={[
                    'sale-type-option',
                    tipoVenda === 'PRAZO'
                      ? 'sale-type-option--selected'
                      : '',
                    ehBalcao ? 'sale-type-option--disabled' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  disabled={ehBalcao}
                  onClick={() => handleSelecionarTipo('PRAZO')}
                  title={
                    ehBalcao
                      ? 'Cliente Balcão não pode comprar a prazo'
                      : undefined
                  }
                  type="button"
                >
                  <Clock3 size={17} />
                  <span>
                    <strong>A prazo</strong>
                    <small>{ehBalcao ? 'Indisponível' : 'Receber depois'}</small>
                  </span>
                </button>
              </div>
            </div>

            {tipoVenda === 'AVISTA' ? (
              <div className="field-group payment-group">
                <label>Forma de pagamento</label>
                <div className="payment-options" role="group" aria-label="Tipo de pagamento">
                  <button
                    aria-pressed={!pagamentoComposto}
                    className={!pagamentoComposto ? 'payment-option payment-option--selected' : 'payment-option'}
                    onClick={() => setPagamentoComposto(false)}
                    type="button"
                  >
                    {!pagamentoComposto && <Check size={14} />}
                    Pagamento único
                  </button>
                  <button
                    aria-pressed={pagamentoComposto}
                    className={pagamentoComposto ? 'payment-option payment-option--selected' : 'payment-option'}
                    onClick={() => {
                      if (!pagamentoComposto) {
                        setFormasPagamentoCompostas(['DINHEIRO'])
                        setValoresPagamentoCompostos(atual => ({
                          ...atual,
                          DINHEIRO: total.toFixed(2),
                        }))
                        setPagamentoComposto(true)
                      }
                    }}
                    type="button"
                  >
                    {pagamentoComposto && <Check size={14} />}
                    Pagamento composto
                  </button>
                </div>
                {!pagamentoComposto ? (
                  <>
                    <div className="payment-options">
                      {formasPagamento.map((forma) => (
                    <button
                      key={forma.value}
                      className={
                        formaPagamento === forma.value
                          ? 'payment-option payment-option--selected'
                          : 'payment-option'
                      }
                      onClick={() => {
                        setFormaPagamento(forma.value)
                        if (forma.value === 'PIX' && !pixContaId) {
                          setPixContaId(contasPix.find(conta => conta.ativo)?.id ?? '')
                        }
                      }}
                      type="button"
                    >
                      {formaPagamento === forma.value && <Check size={14} />}
                      {forma.label}
                    </button>
                  ))}
                    </div>
                  </>
                ) : (
                  <div className="grid gap-3">
                    <p className="text-sm text-muted-foreground">
                      Selecione os métodos usados e informe quanto foi recebido em cada um.
                    </p>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {formasPagamento.map(forma => {
                        const selecionada = formasPagamentoCompostas.includes(forma.value)
                        return (
                          <label key={forma.value} className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm">
                            <input
                              type="checkbox"
                              checked={selecionada}
                              onChange={event => {
                                const marcada = event.currentTarget.checked
                                setFormasPagamentoCompostas(atual =>
                                  marcada
                                    ? [...atual, forma.value]
                                    : atual.filter(item => item !== forma.value),
                                )
                                if (forma.value === 'PIX' && marcada && !pixContaId) {
                                  setPixContaId(contasPix.find(conta => conta.ativo)?.id ?? '')
                                }
                              }}
                            />
                            <span>{forma.label}</span>
                          </label>
                        )
                      })}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {formasPagamento
                        .filter(forma => formasPagamentoCompostas.includes(forma.value))
                        .map(forma => (
                          <label key={forma.value} className="flex flex-col gap-1 text-sm font-medium">
                            Valor em {forma.label} (R$)
                            <input
                              aria-label={`Valor em ${forma.label}`}
                              className="min-h-10 rounded-lg border border-input bg-background px-3 tabular-nums"
                              min="0"
                              step="0.01"
                              type="number"
                              value={valoresPagamentoCompostos[forma.value]}
                              onChange={event => {
                                const valor = event.currentTarget.value
                                setValoresPagamentoCompostos(atual => ({
                                  ...atual,
                                  [forma.value]: valor,
                                }))
                              }}
                            />
                          </label>
                        ))}
                    </div>
                    <p
                      className={`rounded-lg border p-3 text-sm ${pagamentoCompostoValido ? 'border-success/30 bg-success-soft text-success-foreground' : 'border-destructive/30 bg-destructive/5 text-destructive'}`}
                      role="status"
                      aria-live="polite"
                    >
                      Soma informada: {formatarMoeda(somaCompostaCentavos / 100)} de {formatarMoeda(total)}.
                      {!pagamentoCompostoValido && ' A soma deve corresponder exatamente ao total, com pelo menos dois valores positivos.'}
                    </p>
                  </div>
                )}
                {((pagamentoComposto && formasPagamentoCompostas.includes('PIX'))
                  || (!pagamentoComposto && formaPagamento === 'PIX')) && (
                  <div className="pix-checkout" aria-live="polite">
                    {contasPix.length ? (
                      <>
                        <label htmlFor="pix-account-select">Conta Pix para receber</label>
                        <select
                          id="pix-account-select"
                          required
                          value={pixContaId}
                          onChange={event => {
                            setPixContaId(event.target.value)
                            setPagamentoConfirmado(false)
                            setErro('')
                          }}
                        >
                          <option value="" disabled>Selecione uma conta Pix</option>
                          {contasPix.filter(conta => conta.ativo).map(conta => (
                            <option key={conta.id} value={conta.id}>
                              {conta.nome} · {conta.pix_key}
                            </option>
                          ))}
                        </select>
                        {pixQr.payload && contaPixSelecionada && (
                          <div className="pix-checkout-qr">
                            <QRCodeSVG value={pixQr.payload} size={176} level="M" title={`Pix de ${formatarMoeda(valorPix)} para ${contaPixSelecionada.nome}`} />
                            <div>
                              <strong>{formatarMoeda(valorPix)}</strong>
                              <span>{contaPixSelecionada.pix_receiver_name} · {contaPixSelecionada.nome}</span>
                              <button type="button" onClick={() => void copiarCodigoPix()}>
                                <Copy size={15} /> Copiar código Pix
                              </button>
                            </div>
                          </div>
                        )}
                        {pixQr.erro && <p className="alert alert--error" role="alert">{pixQr.erro}</p>}
                      </>
                    ) : (
                      <p role="alert">Nenhuma conta Pix ativa encontrada. Cadastre uma em Configurações da loja antes de receber por Pix.</p>
                    )}
                  </div>
                )}
                {exigeConfirmacao && (
                  <label className="payment-confirmation">
                    <input type="checkbox" checked={pagamentoConfirmado}
                      onChange={event => setPagamentoConfirmado(event.currentTarget.checked)} />
                    {pagamentoComposto
                      ? 'Confirmei o recebimento dos valores em Pix e/ou cartão'
                      : formaPagamento === 'PIX'
                        ? 'Confirmei o recebimento na conta Pix selecionada'
                        : 'Confirmei o recebimento no terminal ou banco'}
                  </label>
                )}
              </div>
            ) : (
              <div className="field-group payment-group">
                <label htmlFor="prazo-dias">Prazo para pagamento</label>
                <div className="deadline-control">
                  <input
                    id="prazo-dias"
                    max="365"
                    min="0"
                    onChange={(event) => {
                      const dias = Number(event.currentTarget.value)
                      if (Number.isInteger(dias) && dias >= 0 && dias <= 365) {
                        setPrazoDias(dias)
                      }
                    }}
                    type="number"
                    value={prazoDias}
                  />
                  <span>dias</span>
                </div>
                <span className="field-hint">
                  Vencimento em {dataVencimento(prazoDias)}
                </span>
              </div>
            )}

            <div className="checkout-divider" />
            <div className="checkout-breakdown">
              <span>Itens ({quantidadeTotal})</span>
              <strong>{formatarMoeda(total)}</strong>
            </div>
            <div className="checkout-breakdown checkout-breakdown--total">
              <span>Total a cobrar</span>
              <strong>{formatarMoeda(total)}</strong>
            </div>

            <button
              className="finish-sale-button"
              disabled={
                finalizando ||
                  !rascunho.pronto ||
                consultandoPreco ||
                Boolean(vendaConcluida) ||
                itens.length === 0 ||
                !clienteId ||
                !vendedorId ||
                (tipoVenda === 'AVISTA' && pagamentoComposto && !pagamentoCompostoValido) ||
                (tipoVenda === 'AVISTA' && usaPixAtivo && !contaPixSelecionada) ||
                (tipoVenda === 'AVISTA' && usaPixAtivo && !pixQr.payload) ||
                (tipoVenda === 'AVISTA' && exigeConfirmacao && !pagamentoConfirmado) ||
                total <= 0
              }
              onClick={() => void handleFinalizar()}
              type="button"
            >
              {finalizando ? (
                <>
                  <span className="button-spinner" />
                  Finalizando...
                </>
              ) : (
                <>
                  Finalizar venda
                  <ArrowRight size={19} />
                </>
              )}
            </button>
            <span className="finish-shortcut">Ctrl + Enter para finalizar</span>
          </section>

          <div className="checkout-note">
            <CheckCircle2 size={16} />
            <span>
              A disponibilidade será validada conforme a política de estoque da loja.
            </span>
          </div>
        </aside>
      </div>

      {vendaConcluida && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              handleNovaVenda()
            }
          }}
        >
          <div
            aria-labelledby="sale-success-title"
            aria-modal="true"
            className="success-modal"
            role="dialog"
          >
            <button
              aria-label="Fechar"
              className="modal-close"
              onClick={handleNovaVenda}
              type="button"
            >
              <X size={19} />
            </button>
            <span className="success-icon">
              <CheckCircle2 size={30} />
            </span>
            <div className="eyebrow">VENDA REGISTRADA</div>
            <h2 id="sale-success-title">{vendaConcluida.serverId ? 'Venda sincronizada' : 'Venda salva no dispositivo'}</h2>
            <p>
              {vendaConcluida.conflito
                ? `A venda precisa de revisão na fila. ${vendaConcluida.conflito}`
                : vendaConcluida.serverId
                  ? 'O servidor confirmou a venda.'
                  : 'A venda aguarda confirmação do servidor. Você pode iniciar outra venda.'}
            </p>
            <div className="success-modal-actions">
              <button
                className="secondary-button"
                onClick={handleNovaVenda}
                type="button"
              >
                Nova venda
              </button>
              <button
                className="primary-button"
                onClick={() => vendaConcluida.serverId
                  ? navigate(`/vendas/${vendaConcluida.serverId}/romaneio`) : window.print()}
                type="button"
              >
                <Printer size={17} />
                {vendaConcluida.serverId ? 'Ver romaneio' : 'Imprimir provisório'}
              </button>
            </div>
          </div>
        </div>
      )}
      {vendaConcluida && <ReciboLocal id={vendaConcluida.id} data={vendaConcluida.data} recibo={vendaConcluida.recibo} />}
    </section>
  )
}

export default PDV
