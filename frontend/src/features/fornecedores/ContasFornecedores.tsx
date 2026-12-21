import { useEffect, useRef, useState } from 'react'
import { FileText, Plus, RotateCcw, X } from 'lucide-react'
import { listarFornecedores } from '../../services/FornecedorService'
import {
  consultarContasFornecedores, detalharContaFornecedor, estornarPagamentoFornecedor, obterContaFornecedor,
  registrarPagamentoFornecedor, tiposPagamento,
} from '../../services/FornecedorFinanceiroService'
import type {
  ConsultaContasFornecedor, ContaFornecedor, TipoPagamentoFornecedor,
} from '../../services/FornecedorFinanceiroService'

const dinheiro = (valor: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor)
const dia = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date())
const dataCurta = (valor: string) => new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', dateStyle: 'short',
}).format(new Date(valor.length === 10 ? `${valor}T12:00:00-03:00` : valor))
const erroTexto = (erro: unknown) => erro instanceof Error ? erro.message : 'Não foi possível concluir a operação.'
const botao = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50'
const primario = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50'
const campo = 'min-h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'

export function ContasFornecedores({ fornecedorInicial = '', entradaInicial = '' }: {
  fornecedorInicial?: string; entradaInicial?: string
}) {
  const [fornecedor, setFornecedor] = useState(fornecedorInicial)
  const [fornecedores, setFornecedores] = useState<{ id: string; nome: string }[]>([])
  const [consulta, setConsulta] = useState<ConsultaContasFornecedor | null>(null)
  const [conta, setConta] = useState<ContaFornecedor | null>(null)
  const [selecionada, setSelecionada] = useState(entradaInicial)
  const [busca, setBusca] = useState('')
  const [buscaAplicada, setBuscaAplicada] = useState('')
  const [status, setStatus] = useState('TODOS')
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [erroFornecedores, setErroFornecedores] = useState('')
  const [versao, setVersao] = useState(0)
  const [pagina, setPagina] = useState(1)
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (busca.trim() !== buscaAplicada) {
        setCarregando(true)
        setBuscaAplicada(busca.trim())
      }
    }, 300)
    return () => window.clearTimeout(timer)
  }, [busca, buscaAplicada])

  useEffect(() => {
    let ativo = true
    consultarContasFornecedores({ fornecedor, busca: buscaAplicada, situacao: status, pagina })
      .then(dados => {
        if (!ativo) return
        setConsulta(dados)
        setErro('')
      }).catch((e: unknown) => { if (ativo) { setConsulta(null); setErro(erroTexto(e)) } })
      .finally(() => { if (ativo) setCarregando(false) })
    return () => { ativo = false }
  }, [fornecedor, buscaAplicada, status, pagina, versao])

  useEffect(() => {
    let ativo = true
    listarFornecedores().then(lista => { if (ativo) { setFornecedores(lista); setErroFornecedores('') } })
      .catch((e: unknown) => { if (ativo) setErroFornecedores(erroTexto(e)) })
    return () => { ativo = false }
  }, [versao])

  useEffect(() => {
    let ativo = true
    if (!selecionada) return
    obterContaFornecedor(selecionada).then(c => { if (ativo) setConta(c) })
      .catch((e: unknown) => { if (ativo) { setErro(erroTexto(e)); setConta(null) } })
    return () => { ativo = false }
  }, [selecionada, versao])

  const paginas = Math.max(1, Math.ceil((consulta?.total ?? 0) / 10))
  const paginaAtual = consulta?.pagina ?? 1

  function selecionar(id: string) {
    setConta(null)
    setSelecionada(id)
  }

  function atualizar() {
    setCarregando(true)
    setVersao(v => v + 1)
  }

  return (
    <section className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {([['Total dos pedidos', 'valor_total'], ['Total lançado', 'valor_pago'], ['Saldo a pagar', 'saldo']] as const).map(([rotulo, chave]) => (
          <article className="rounded-xl border border-border bg-card p-4 shadow-sm" key={chave}>
            <p className="text-sm text-muted-foreground">{rotulo}</p>
            <p className={`mt-2 text-xl font-semibold tabular-nums ${chave === 'saldo' ? 'text-warning-foreground' : ''}`}>{consulta ? dinheiro(Number(consulta.totais[chave])) : '—'}</p>
          </article>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Os totais consideram os pedidos finalizados do fornecedor selecionado. Frete lançado como pagamento abate o saldo.</p>
      {aviso && <p role="status" className="rounded-lg bg-success-soft p-3 text-sm text-success-foreground">{aviso}</p>}
      {erro && <div role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{erro} <button className={botao} onClick={atualizar} type="button">Tentar novamente</button></div>}
      {erroFornecedores && <div role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{erroFornecedores} <button className={botao} onClick={atualizar} type="button">Recarregar fornecedores</button></div>}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <div className="flex flex-col gap-3 border-b border-border p-4">
          <h2 className="text-lg font-semibold">Pedidos e saldos</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-sm font-medium">Fornecedor
              <select className={campo} value={fornecedor} onChange={e => { setFornecedor(e.target.value); selecionar(''); setPagina(1); setCarregando(true) }}>
                <option value="">Todos os fornecedores</option>
                {fornecedores.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">Buscar
              <input className={campo} type="search" placeholder="Fornecedor ou pedido" value={busca} onChange={e => { setBusca(e.target.value); setPagina(1) }} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">Situação
              <select className={campo} value={status} onChange={e => { setStatus(e.target.value); setPagina(1); setCarregando(true) }}>
                <option value="TODOS">Todos</option><option value="ABERTO">Com saldo</option><option value="QUITADO">Quitados</option>
              </select>
            </label>
          </div>
        </div>
        {carregando ? <p className="p-6 text-sm text-muted-foreground" role="status">Carregando pedidos...</p> :
          !consulta?.contas.length ? <p className="p-6 text-sm text-muted-foreground">Nenhum pedido finalizado encontrado.</p> :
          <ul className="divide-y divide-border">
            {consulta.contas.map(c => (
              <li key={c.entrada_id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold">{c.fornecedor_nome}</p>
                  <p className="text-xs text-muted-foreground">{dataCurta(c.data)} · Pedido {c.entrada_id.slice(0, 8).toUpperCase()}</p>
                  {c.observacao && <p className="mt-1 text-sm text-muted-foreground">{c.observacao}</p>}
                </div>
                <div className="grid grid-cols-3 gap-3 text-sm sm:gap-6">
                  {([['Pedido', c.valor_total], ['Lançado', c.valor_pago], ['Saldo', c.saldo]] as const).map(([rotulo, valor]) => (
                    <div key={rotulo}><p className="text-xs text-muted-foreground">{rotulo}</p><p className="font-medium tabular-nums">{dinheiro(Number(valor))}</p></div>
                  ))}
                </div>
                <button className={botao} onClick={() => selecionar(c.entrada_id)} type="button">
                  <FileText aria-hidden="true" className="size-4" /> Detalhar
                </button>
              </li>
            ))}
          </ul>}
        {paginas > 1 && <nav aria-label="Paginação dos pedidos" className="flex items-center justify-end gap-3 border-t border-border p-3">
          <button className={botao} disabled={paginaAtual <= 1} onClick={() => { setPagina(paginaAtual - 1); setCarregando(true) }} type="button">Anterior</button>
          <span className="text-sm">{paginaAtual} / {paginas}</span>
          <button className={botao} disabled={paginaAtual >= paginas} onClick={() => { setPagina(paginaAtual + 1); setCarregando(true) }} type="button">Próxima</button>
        </nav>}
      </section>
      {conta && <DetalheConta key={conta.entrada_id} conta={conta} versao={versao}
        onClose={() => selecionar('')}
        onAlterado={(mensagem) => { setAviso(mensagem); atualizar() }} />}
    </section>
  )
}

function DetalheConta({ conta, versao, onClose, onAlterado }: {
  conta: ContaFornecedor; versao: number; onClose: () => void; onAlterado: (mensagem: string) => void
}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [dados, setDados] = useState<Awaited<ReturnType<typeof detalharContaFornecedor>> | null>(null)
  const [erro, setErro] = useState('')
  const [falhaDetalhe, setFalhaDetalhe] = useState('')
  const [tentativa, setTentativa] = useState(0)
  const [mensagem, setMensagem] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [formulario, setFormulario] = useState(false)
  const [data, setData] = useState(dia)
  const [tipo, setTipo] = useState<TipoPagamentoFornecedor>('PIX')
  const [valor, setValor] = useState('')
  const [observacao, setObservacao] = useState('')
  const [chave, setChave] = useState(() => crypto.randomUUID())
  const [estorno, setEstorno] = useState('')
  const [motivo, setMotivo] = useState('')

  useEffect(() => {
    const el = dialogo.current
    el?.showModal()
    return () => { if (el?.open) el.close() }
  }, [])
  useEffect(() => {
    let ativo = true
    detalharContaFornecedor(conta.entrada_id).then(d => { if (ativo) setDados(d) })
      .catch((e: unknown) => { if (ativo) setFalhaDetalhe(erroTexto(e)) })
    return () => { ativo = false }
  }, [conta.entrada_id, versao, tentativa])

  async function pagar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const numero = Number(valor)
    if (!Number.isFinite(numero) || numero <= 0 || Math.round(numero * 100) > Math.round(Number(conta.saldo) * 100)) {
      setErro('Informe um valor positivo até o saldo disponível.')
      return
    }
    setSalvando(true)
    setErro('')
    try {
      await registrarPagamentoFornecedor({ entrada: conta.entrada_id, data, tipo, valor: numero, chave, observacao: observacao.trim() })
      setFormulario(false); setValor(''); setObservacao(''); setChave(crypto.randomUUID())
      setMensagem('Lançamento registrado.')
      onAlterado('Lançamento registrado.')
    } catch (e) { setErro(erroTexto(e)) } finally { setSalvando(false) }
  }
  async function confirmarEstorno(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSalvando(true); setErro('')
    try {
      await estornarPagamentoFornecedor(estorno, motivo.trim())
      setEstorno(''); setMotivo('')
      setMensagem('Lançamento estornado.')
      onAlterado('Lançamento estornado.')
    } catch (e) { setErro(erroTexto(e)) } finally { setSalvando(false) }
  }
  return (
    <dialog ref={dialogo} className="fixed inset-0 m-0 grid h-dvh max-h-none w-full max-w-none place-items-center bg-transparent p-3 backdrop:bg-slate-950/45"
      onCancel={e => { e.preventDefault(); if (!salvando) onClose() }}>
      <section aria-labelledby="conta-fornecedor-titulo" className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-border bg-card p-5 text-card-foreground shadow-xl sm:p-6">
        <header className="flex items-start justify-between gap-3">
          <div><h2 id="conta-fornecedor-titulo" className="text-xl font-semibold">{conta.fornecedor_nome}</h2>
            <p className="text-sm text-muted-foreground">Pedido {conta.entrada_id.slice(0, 8).toUpperCase()} · {dataCurta(conta.data)}</p></div>
          <button aria-label="Fechar detalhes" className={botao} disabled={salvando} onClick={onClose} type="button"><X className="size-4" /></button>
        </header>
        <div className="my-4 grid grid-cols-3 gap-3 rounded-lg bg-muted/50 p-3 text-sm">
          {([['Pedido', conta.valor_total], ['Lançado', conta.valor_pago], ['Saldo', conta.saldo]] as const).map(([nome, v]) =>
            <div key={nome}><p className="text-xs text-muted-foreground">{nome}</p><p className="font-semibold tabular-nums">{dinheiro(Number(v))}</p></div>)}
        </div>
        {erro && <p role="alert" className="my-3 rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{erro}</p>}
        {mensagem && <p role="status" className="my-3 rounded-lg bg-success-soft p-3 text-sm text-success-foreground">{mensagem}</p>}
        <h3 className="font-semibold">Itens do pedido</h3>
        {falhaDetalhe ? <div role="alert" className="my-3 text-sm text-destructive">{falhaDetalhe} <button className={botao} type="button" onClick={() => { setFalhaDetalhe(''); setTentativa(t => t + 1) }}>Tentar novamente</button></div> :
          !dados ? <p className="my-3 text-sm text-muted-foreground">Carregando detalhes...</p> :
          <ul className="my-2 divide-y divide-border text-sm">{dados.itens.map(i =>
            <li key={i.id} className="flex justify-between gap-3 py-2"><span>{i.produto?.nome ?? 'Produto'} · {Number(i.quantidade).toLocaleString('pt-BR')} {i.produto?.unidade} × {dinheiro(Number(i.custo_unitario))}</span>
              <span className="whitespace-nowrap font-medium">{dinheiro(Number(i.valor_total))}</span></li>)}</ul>}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Lançamentos</h3>
          {Number(conta.saldo) > 0 && !formulario && <button className={primario} onClick={() => { setFormulario(true); setValor(String(conta.saldo)); setEstorno(''); setErro('') }} type="button"><Plus className="size-4" /> Registrar pagamento</button>}
        </div>
        {formulario && <form className="my-4 grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-2" onSubmit={pagar}>
          <label className="flex flex-col gap-1 text-sm font-medium">Data do lançamento
            <input className={campo} type="date" required min={new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date(conta.data))} max={dia()} value={data} onChange={e => setData(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">Tipo
            <select className={campo} value={tipo} onChange={e => setTipo(e.target.value as TipoPagamentoFornecedor)}>
              {Object.entries(tiposPagamento).map(([k, v]) => <option value={k} key={k}>{v}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">Valor (R$)
            <input className={campo} required type="number" min="0.01" step="0.01" max={Number(conta.saldo)} value={valor} onChange={e => setValor(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">Observação
            <input className={campo} maxLength={500} value={observacao} onChange={e => setObservacao(e.target.value)} placeholder="Opcional" />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button className={primario} disabled={salvando} type="submit">{salvando ? 'Salvando...' : 'Confirmar lançamento'}</button>
            <button className={botao} disabled={salvando} onClick={() => { setFormulario(false); setErro('') }} type="button">Cancelar</button>
          </div>
        </form>}
        {dados && dados.pagamentos.length === 0 && <p className="my-3 text-sm text-muted-foreground">Nenhum lançamento registrado.</p>}
        <ul className="mt-3 divide-y divide-border">
          {dados?.pagamentos.map(p => <li className="py-3" key={p.id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><p className="text-sm font-medium">{tiposPagamento[p.tipo]} · {dinheiro(Number(p.valor))}</p>
                <p className="text-xs text-muted-foreground">{dataCurta(p.data)}{p.estornado_em ? ' · Estornado' : ''}</p>
                {p.observacao && <p className="text-sm text-muted-foreground">{p.observacao}</p>}
                {p.motivo_estorno && <p className="text-sm text-muted-foreground">Motivo: {p.motivo_estorno}</p>}</div>
              {!p.estornado_em && <button className={botao} disabled={salvando} onClick={() => { setEstorno(p.id); setFormulario(false); setErro('') }} type="button"><RotateCcw className="size-4" /> Estornar</button>}
            </div>
            {estorno === p.id && <form className="mt-3 flex flex-col gap-2" onSubmit={confirmarEstorno}>
              <label className="flex flex-col gap-1 text-sm font-medium">Motivo do estorno
                <input className={campo} required minLength={3} maxLength={500} value={motivo} onChange={e => setMotivo(e.target.value)} />
              </label>
              <div className="flex gap-2"><button className={primario} disabled={salvando} type="submit">Confirmar estorno</button>
                <button className={botao} onClick={() => setEstorno('')} type="button">Cancelar</button></div>
            </form>}
          </li>)}
        </ul>
      </section>
    </dialog>
  )
}
