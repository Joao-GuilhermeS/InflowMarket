import { useEffect, useState } from 'react'
import { Activity, ArrowLeft, ArrowUpRight, RefreshCw, Search } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import {
  corrigirPagamentoFornecedor,
  corrigirRecebimento,
  dataHora,
  detalharMovimentacao,
  listarMovimentacoes,
  moeda,
  type DetalheMovimentacao,
  type MovimentacaoResumo,
  type TipoMovimentacao,
} from '../services/MovimentacaoService'

const nomes: Record<TipoMovimentacao, string> = {
  venda: 'Venda',
  recebimento: 'Recebimento',
  entrada: 'Entrada de mercadoria',
  'pagamento-fornecedor': 'Pagamento a fornecedor',
  'estorno-fornecedor': 'Estorno de pagamento a fornecedor',
  devolucao: 'Devolução',
  cancelamento: 'Cancelamento',
  'cancelamento-entrada': 'Cancelamento de entrada',
  correcao: 'Correção',
}

const tipos = Object.keys(nomes) as TipoMovimentacao[]

function MovimentoItem({ item }: { item: MovimentacaoResumo }) {
  return <Link
    className="group flex min-h-16 flex-col justify-between gap-2 rounded-xl border border-border bg-card p-4 transition hover:border-primary/40 hover:bg-accent/40 sm:flex-row sm:items-center"
    to={`/movimentacoes/${item.tipo}/${item.id}`}
  >
    <span className="flex items-start gap-3">
      <ArrowUpRight aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary" />
      <span className="min-w-0">
        <strong className="block text-sm font-semibold text-foreground">{nomes[item.tipo]}</strong>
        <small className="mt-1 block text-muted-foreground">{item.nome} · {dataHora(item.data)} · {item.status}</small>
      </span>
    </span>
    <span className="flex items-center justify-between gap-4 pl-7 sm:pl-0">
      <strong className="tabular-nums text-primary">{moeda(item.valor)}</strong>
      <span className="sr-only">Abrir detalhes</span>
    </span>
  </Link>
}

function valorParaDataHoraLocal(valor: string) {
  const data = new Date(valor)
  if (!Number.isFinite(data.getTime())) return ''
  return new Date(data.getTime() - data.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function EditorMovimentacao({ id, edicao, aoSalvar, aoCancelar }: {
  id: string
  edicao: NonNullable<DetalheMovimentacao['edicao']>
  aoSalvar: () => void
  aoCancelar: () => void
}) {
  const [valor, setValor] = useState(edicao.valor.toFixed(2))
  const [forma, setForma] = useState(edicao.forma)
  const [data, setData] = useState(edicao.tipo === 'recebimento' ? valorParaDataHoraLocal(edicao.data) : edicao.data.slice(0, 10))
  const [observacao, setObservacao] = useState(edicao.observacao)
  const [pixDestino, setPixDestino] = useState(edicao.pixDestino ?? edicao.pixContas?.[0]?.pixKey ?? '')
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const numero = Number(valor)
  const excedeLimite = !Number.isFinite(numero) || numero <= 0 || numero > edicao.limite
  const diferenca = Number.isFinite(numero) ? Math.round((numero - edicao.valor) * 100) / 100 : 0
  const opcoesForma = edicao.tipo === 'recebimento'
    ? [['DINHEIRO','Dinheiro'],['PIX','Pix'],['CARTAO','Cartão'],['TRANSFERENCIA','Transferência'],['CHEQUE','Cheque']]
    : [['DINHEIRO','Dinheiro'],['PIX','Pix'],['FRETE','Frete'],['TRANSFERENCIA','Transferência'],['BOLETO','Boleto'],['OUTRO','Outro']]

  async function salvar(event: React.FormEvent) {
    event.preventDefault()
    if (salvando || excedeLimite || motivo.trim().length < 3 || !data || (edicao.tipo === 'recebimento' && forma === 'PIX' && !pixDestino)) return
    setSalvando(true)
    setErro('')
    try {
      if (edicao.tipo === 'recebimento') {
        await corrigirRecebimento({
          id,
          valor: numero,
          forma,
          data: new Date(data).toISOString(),
          pixDestino: forma === 'PIX' ? pixDestino : null,
          observacao,
          motivo: motivo.trim(),
        })
      } else {
        await corrigirPagamentoFornecedor({
          id,
          valor: numero,
          forma,
          data,
          observacao,
          motivo: motivo.trim(),
        })
      }
      aoSalvar()
    } catch (error) {
      setErro(error instanceof Error ? error.message : 'Não foi possível corrigir o lançamento.')
    } finally {
      setSalvando(false)
    }
  }

  return <section className="rounded-2xl border border-primary/30 bg-card p-4 shadow-sm sm:p-5">
    <h2 className="text-base font-semibold">Corrigir lançamento</h2>
    <p className="mt-1 text-sm text-muted-foreground">A alteração mantém o lançamento original no histórico e registra motivo, responsável e valores antes/depois.</p>
    <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={event => void salvar(event)}>
      <label className="flex flex-col gap-1 text-sm font-medium">Data{edicao.tipo === 'recebimento' ? ' e hora' : ''}
        <input required className="min-h-10 rounded-lg border border-input bg-background px-3" type={edicao.tipo === 'recebimento' ? 'datetime-local' : 'date'} value={data} onChange={event => setData(event.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Valor (R$)
        <input required className="min-h-10 rounded-lg border border-input bg-background px-3 tabular-nums" type="number" min="0.01" step="0.01" value={valor} onChange={event => setValor(event.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Forma de pagamento
        <select className="min-h-10 rounded-lg border border-input bg-background px-3" value={forma} onChange={event => setForma(event.target.value)}>
          {opcoesForma.map(([codigo, rotulo]) => <option value={codigo} key={codigo}>{rotulo}</option>)}
        </select>
      </label>
      {edicao.tipo === 'recebimento' && forma === 'PIX' && <label className="flex flex-col gap-1 text-sm font-medium">Conta/chave Pix que recebeu
        <select required className="min-h-10 rounded-lg border border-input bg-background px-3" value={pixDestino} onChange={event => setPixDestino(event.target.value)}>
          <option value="" disabled>Selecione a conta Pix</option>
          {edicao.pixDestino && !edicao.pixContas?.some(conta => conta.pixKey === edicao.pixDestino) && <option value={edicao.pixDestino}>Chave histórica · {edicao.pixDestino}</option>}
          {edicao.pixContas?.map(conta => <option value={conta.pixKey} key={conta.pixKey}>{conta.nome} · {conta.pixKey}</option>)}
        </select>
      </label>}
      <label className="flex flex-col gap-1 text-sm font-medium">Observação
        <input className="min-h-10 rounded-lg border border-input bg-background px-3" maxLength={edicao.tipo === 'recebimento' ? 2000 : 500} value={observacao} onChange={event => setObservacao(event.target.value)} />
      </label>
      <div className={`rounded-lg p-3 text-sm sm:col-span-2 ${excedeLimite ? 'border border-destructive/30 bg-destructive/5 text-destructive' : 'bg-muted text-muted-foreground'}`} aria-live="polite">
        <strong className="block text-foreground">Prévia e procedimento</strong>
        <span className="mt-1 block">Saldo disponível para esta correção: {moeda(edicao.limite)}. Variação no lançamento: {diferenca >= 0 ? '+' : ''}{moeda(diferenca)}.</span>
        {edicao.tipo === 'recebimento'
          ? <span className="mt-1 block">Ao confirmar, o recebimento será reaplicado ao pedido de referência e, se necessário, pelo critério FIFO; os saldos das vendas e do cliente serão recalculados.</span>
          : <span className="mt-1 block">Ao confirmar, o pagamento será validado contra o saldo da entrada relacionada e os valores a pagar serão recalculados.</span>}
        {excedeLimite && <span className="mt-1 block font-medium">O valor excede o saldo permitido. Corrija primeiro os recebimentos/pagamentos ou o lançamento relacionado indicado, depois refaça esta correção.</span>}
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">Motivo da correção
        <textarea required minLength={3} maxLength={2000} rows={3} className="rounded-lg border border-input bg-background p-3" value={motivo} onChange={event => setMotivo(event.target.value)} placeholder="Explique o que estava incorreto." />
      </label>
      {erro && <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive sm:col-span-2" role="alert">{erro}</p>}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button className="min-h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50" disabled={salvando || excedeLimite || motivo.trim().length < 3} type="submit">{salvando ? 'Salvando correção…' : 'Confirmar correção'}</button>
        <button className="min-h-10 rounded-lg border border-border px-4 text-sm" disabled={salvando} onClick={aoCancelar} type="button">Cancelar</button>
      </div>
    </form>
  </section>
}

function ListaMovimentacoes() {
  const { usuario } = useAuth()
  const tenantId = usuario?.tenant_id ?? null
  const [itens, setItens] = useState<MovimentacaoResumo[]>([])
  const [total, setTotal] = useState(0)
  const [consultaConcluida, setConsultaConcluida] = useState('')
  const [erro, setErro] = useState('')
  const [revisao, setRevisao] = useState(0)
  const [busca, setBusca] = useState('')
  const [tipo, setTipo] = useState<TipoMovimentacao | 'todas'>('todas')
  const [pagina, setPagina] = useState(1)
  const chaveConsulta = JSON.stringify([tenantId, tipo, busca, pagina, revisao])
  const carregando = chaveConsulta !== consultaConcluida

  useEffect(() => {
    let ativo = true
    listarMovimentacoes({ tenantId, tipo: tipo === 'todas' ? null : tipo, busca, pagina })
      .then(resultado => {
        if (!ativo) return
        setItens(resultado.itens)
        setTotal(resultado.total)
        setErro('')
      })
      .catch((error: unknown) => {
        if (!ativo) return
        setErro(error instanceof Error ? error.message : 'Não foi possível carregar as movimentações.')
      })
      .finally(() => { if (ativo) setConsultaConcluida(chaveConsulta) })
    return () => { ativo = false }
  }, [tenantId, revisao, tipo, busca, pagina, chaveConsulta])
  const totalPaginas = Math.max(1, Math.ceil(total / 50))

  return <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-6">
    <Link className="inline-flex w-fit items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground" to="/dashboard">
      <ArrowLeft aria-hidden="true" className="size-4" /> Voltar ao Dashboard
    </Link>
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <span className="text-xs font-semibold uppercase tracking-wider text-primary">Histórico operacional</span>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Movimentações</h1>
        <p className="mt-2 text-sm text-muted-foreground">Vendas, recebimentos, entradas, estornos e cancelamentos da loja.</p>
      </div>
      <button className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-border px-3 text-sm font-medium hover:bg-accent disabled:opacity-50" onClick={() => setRevisao(value => value + 1)} disabled={carregando} type="button">
        <RefreshCw aria-hidden="true" className="size-4" /> Atualizar
      </button>
    </header>
    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_15rem]">
        <label className="flex min-h-10 items-center gap-2 rounded-lg border border-input px-3">
          <Search aria-hidden="true" className="size-4 text-muted-foreground" />
          <span className="sr-only">Buscar movimentações</span>
          <input className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" type="search" value={busca} onChange={event => { setBusca(event.target.value); setPagina(1) }} placeholder="Buscar por pessoa ou status" />
        </label>
        <label className="flex min-h-10 items-center gap-2 rounded-lg border border-input px-3 text-sm">
          <span className="shrink-0 text-muted-foreground">Tipo</span>
          <select className="min-w-0 flex-1 bg-transparent outline-none" value={tipo} onChange={event => { setTipo(event.target.value as TipoMovimentacao | 'todas'); setPagina(1) }}>
            <option value="todas">Todas</option>
            {tipos.map(value => <option value={value} key={value}>{nomes[value]}</option>)}
          </select>
        </label>
      </div>
      <p className="text-sm text-muted-foreground" role="status">{total} movimentaç{total === 1 ? 'ão' : 'ões'}</p>
      {erro && !carregando && <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">{erro}</div>}
      {carregando ? <p className="py-8 text-center text-sm text-muted-foreground" role="status">Carregando movimentações…</p> :
        !erro && !itens.length ? <div className="py-10 text-center text-sm text-muted-foreground"><Activity aria-hidden="true" className="mx-auto mb-2 size-6" />Nenhuma movimentação encontrada.</div> :
          <div className="grid gap-2">{itens.map(item => <MovimentoItem item={item} key={`${item.tipo}:${item.id}`} />)}</div>}
      {!erro && totalPaginas > 1 && <nav aria-label="Paginação das movimentações" className="flex items-center justify-between border-t border-border pt-4">
        <button className="min-h-10 rounded-lg border border-border px-3 text-sm disabled:opacity-50" type="button" disabled={pagina <= 1 || carregando} onClick={() => setPagina(value => value - 1)}>Anterior</button>
        <span className="text-sm text-muted-foreground">Página {pagina} de {totalPaginas}</span>
        <button className="min-h-10 rounded-lg border border-border px-3 text-sm disabled:opacity-50" type="button" disabled={pagina >= totalPaginas || carregando} onClick={() => setPagina(value => value + 1)}>Próxima</button>
      </nav>}
    </section>
  </main>
}

function DetalheMovimentacaoPage({ tipo, id }: { tipo: TipoMovimentacao; id: string }) {
  const [revisao, setRevisao] = useState(0)
  const [editando, setEditando] = useState(false)
  const [aviso, setAviso] = useState('')
  const chaveConsulta = `${tipo}:${id}:${revisao}`
  const [resultado, setResultado] = useState<{
    chave: string
    detalhe?: DetalheMovimentacao
    erro?: string
  } | null>(null)
  useEffect(() => {
    let ativo = true
    detalharMovimentacao(tipo, id)
      .then(detalhe => { if (ativo) setResultado({ chave: chaveConsulta, detalhe }) })
      .catch((error: unknown) => {
        if (ativo) setResultado({
          chave: chaveConsulta,
          erro: error instanceof Error ? error.message : 'Não foi possível carregar os detalhes.',
        })
      })
    return () => { ativo = false }
  }, [id, revisao, tipo, chaveConsulta])
  const resultadoAtual = resultado?.chave === chaveConsulta ? resultado : null

  if (resultadoAtual?.erro) return <main className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-4 sm:p-6">
    <Link className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground" to="/movimentacoes"><ArrowLeft className="size-4" /> Voltar às movimentações</Link>
    <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert">{resultadoAtual.erro}</p>
    <button className="w-fit rounded-lg border border-border px-4 py-2 text-sm" onClick={() => setRevisao(value => value + 1)} type="button">Tentar novamente</button>
  </main>
  if (!resultadoAtual?.detalhe) return <p className="p-8 text-center text-sm text-muted-foreground" role="status">Carregando detalhes da movimentação…</p>
  const detalhe = resultadoAtual.detalhe

  return <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-6">
    <Link className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground" to="/movimentacoes"><ArrowLeft className="size-4" /> Voltar às movimentações</Link>
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <span className="text-xs font-semibold uppercase tracking-wider text-primary">{nomes[tipo]}</span>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{detalhe.titulo}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{detalhe.resumo.nome} · {dataHora(detalhe.resumo.data)} · {detalhe.resumo.status}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <strong className="tabular-nums text-2xl font-semibold text-primary">{moeda(detalhe.resumo.valor)}</strong>
        {detalhe.edicao && <button className="min-h-10 rounded-lg border border-primary px-4 text-sm font-medium text-primary hover:bg-primary/5" onClick={() => setEditando(value => !value)} type="button">{editando ? 'Fechar edição' : 'Corrigir lançamento'}</button>}
      </div>
    </header>
    {aviso && <p className="rounded-lg border border-success/30 bg-success-soft p-3 text-sm text-success-foreground" role="status">{aviso}</p>}
    {editando && detalhe.edicao && <EditorMovimentacao id={detalhe.resumo.id} edicao={detalhe.edicao} aoCancelar={() => setEditando(false)} aoSalvar={() => { setEditando(false); setAviso('Correção registrada e adicionada ao histórico.'); setRevisao(value => value + 1) }} />}
    <div className="grid gap-4 md:grid-cols-2">
      {detalhe.secoes.map((secao, index) => <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5" key={`${secao.titulo}-${index}`}>
        <h2 className="mb-4 text-base font-semibold">{secao.titulo}</h2>
        {!secao.campos.length ? <p className="text-sm text-muted-foreground">Nenhum item relacionado.</p> :
          <dl className="grid gap-3 sm:grid-cols-2">
            {secao.campos.map((campo, campoIndex) => <div className="min-w-0 border-b border-border/70 pb-2" key={`${campo.rotulo}-${campoIndex}`}>
              <dt className="text-xs text-muted-foreground">{campo.rotulo}</dt>
              <dd className="mt-1 break-words text-sm font-medium">{campo.valor}</dd>
            </div>)}
          </dl>}
      </section>)}
    </div>
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <h2 className="mb-4 text-base font-semibold">Histórico e rastreabilidade</h2>
      {!detalhe.historico.length ? <p className="text-sm text-muted-foreground">Não há eventos de auditoria registrados para este lançamento.</p> :
        <ol className="space-y-4">
          {detalhe.historico.map(evento => <li className="border-l-2 border-primary/30 pl-4" key={evento.id}>
            <p className="text-sm font-semibold">{evento.tipo} · {dataHora(evento.data)}</p>
            <p className="mt-1 text-sm">{evento.descricao}</p>
            <p className="mt-1 text-xs text-muted-foreground">Responsável: {evento.usuario}</p>
            {Boolean(evento.antes || evento.depois) && <details className="mt-2 text-xs">
              <summary className="cursor-pointer font-medium">Ver dados antes e depois</summary>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <pre className="overflow-auto rounded-lg bg-muted p-2">Antes: {JSON.stringify(evento.antes, null, 2)}</pre>
                <pre className="overflow-auto rounded-lg bg-muted p-2">Depois: {JSON.stringify(evento.depois, null, 2)}</pre>
              </div>
            </details>}
          </li>)}
        </ol>}
    </section>
  </main>
}

export default function Movimentacoes() {
  const { tipo: tipoParam, id } = useParams()
  const tipo = tipos.includes(tipoParam as TipoMovimentacao) ? tipoParam as TipoMovimentacao : null
  if (tipoParam && id) return tipo ? <DetalheMovimentacaoPage tipo={tipo} id={id} /> : <main className="p-6"><p role="alert">Tipo de movimentação inválido.</p><Link to="/movimentacoes">Voltar</Link></main>
  return <ListaMovimentacoes />
}
