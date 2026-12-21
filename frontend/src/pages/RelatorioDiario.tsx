import { useEffect, useState } from 'react'
import { ArrowLeft, FileText, Search } from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { listarVendasRelatorio } from '../services/RelatorioVendasService'
import { agruparVendas, dataValida, diaDaVenda } from '../features/relatorio-diario/model'
import type { VendaRelatorio } from '../features/relatorio-diario/model'

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const quantidade = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 })
const dataTexto = (dia: string) => dia.split('-').reverse().join('/')
const campo = 'min-h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'
const botao = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

export default function RelatorioDiario() {
  const [params] = useSearchParams()
  const hoje = diaDaVenda()
  const inicio = params.get('inicio') ?? hoje
  const fim = params.get('fim') ?? inicio
  return <Relatorio key={`${inicio}:${fim}`} inicio={inicio} fim={fim} />
}

function Relatorio({ inicio, fim }: { inicio: string; fim: string }) {
  const { usuario } = useAuth()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const [de, setDe] = useState(dataValida(inicio) ? inicio : '')
  const [ate, setAte] = useState(dataValida(fim) ? fim : '')
  const [vendas, setVendas] = useState<VendaRelatorio[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [erroForm, setErroForm] = useState('')
  const [versao, setVersao] = useState(0)
  const tenantId = usuario?.tenant_id ?? null
  const valido = dataValida(inicio) && dataValida(fim) && inicio <= fim && fim < '9998-12-31'

  useEffect(() => {
    if (!valido) return
    const controle = new AbortController()
    listarVendasRelatorio(tenantId, inicio, fim, controle.signal)
      .then(dados => { if (!controle.signal.aborted) { setVendas(dados); setErro('') } })
      .catch((e: unknown) => {
        if (!controle.signal.aborted) setErro(e instanceof Error ? e.message : 'Não foi possível carregar as vendas.')
      })
      .finally(() => { if (!controle.signal.aborted) setCarregando(false) })
    return () => controle.abort()
  }, [tenantId, inicio, fim, valido, versao])

  function gerar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dataValida(de) || !dataValida(ate) || de > ate || ate >= '9998-12-31') {
      setErroForm('Informe um período válido, com a data final igual ou posterior à inicial.')
      return
    }
    setErroForm('')
    if (de === inicio && ate === fim) {
      setCarregando(true); setErro(''); setVersao(v => v + 1)
    } else {
      const novos = new URLSearchParams({ inicio: de, fim: ate })
      if (novos.toString() !== params.toString()) setParams(novos)
    }
  }

  const grupos = agruparVendas(vendas)
  const total = vendas.reduce((s, v) => s + Math.round(Number(v.valor_total) * 100), 0) / 100
  const retorno = location.pathname + location.search

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col items-start gap-3">
        <Link to="/" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
          <ArrowLeft aria-hidden="true" className="size-4" /> Voltar à visão geral
        </Link>
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.12em] text-primary">Visão geral</p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Relatório diário de vendas</h1>
          <p className="mt-2 text-sm text-muted-foreground">Consulte os pedidos por dia e em ordem alfabética de cliente.</p>
        </div>
      </header>

      <form onSubmit={gerar} className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 shadow-sm sm:flex-row sm:items-end sm:p-5">
        <label className="flex flex-col gap-1.5 text-sm font-medium">Data inicial
          <input className={campo} type="date" required value={de} max={ate || undefined} onChange={e => setDe(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">Data final
          <input className={campo} type="date" required value={ate} min={de || undefined} onChange={e => setAte(e.target.value)} />
        </label>
        <button className={botao} type="submit"><Search aria-hidden="true" className="size-4" /> Gerar relatório</button>
      </form>
      {(erroForm || !valido) && <p role="alert" className="text-sm text-destructive">{erroForm || 'O período informado é inválido.'}</p>}
      {valido && carregando ? <p role="status" className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">Carregando vendas...</p> :
        valido && erro ? <div role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">
          {erro} <button className="ml-2 underline" onClick={() => { setCarregando(true); setVersao(v => v + 1) }} type="button">Tentar novamente</button>
        </div> : valido && <>
          <div className="grid gap-3 sm:grid-cols-2">
            <article className="rounded-xl border border-border bg-card p-4"><p className="text-sm text-muted-foreground">Pedidos no período</p><p className="mt-1 text-2xl font-semibold">{vendas.length}</p></article>
            <article className="rounded-xl border border-border bg-card p-4"><p className="text-sm text-muted-foreground">Total vendido</p><p className="mt-1 text-2xl font-semibold tabular-nums">{moeda.format(total)}</p></article>
          </div>
          <p className="text-xs text-muted-foreground">Vendas canceladas ficam fora do relatório. Cada produto ocupa uma linha dentro do pedido.</p>
          {grupos.length === 0 ? <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border p-8 text-center">
            <FileText aria-hidden="true" className="size-6 text-muted-foreground" />
            <p className="font-medium">Nenhuma venda no período</p>
            <p className="text-sm text-muted-foreground">Selecione outras datas e gere o relatório novamente.</p>
          </div> : grupos.map(grupo => <section key={grupo.dia} className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4">
              <h2 className="font-semibold">{dataTexto(grupo.dia)}</h2>
              <p className="text-sm text-muted-foreground">{grupo.pedidos.length} {grupo.pedidos.length === 1 ? 'pedido' : 'pedidos'}</p>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-sm">
                <thead className="bg-structural text-xs uppercase tracking-wide text-structural-foreground">
                  <tr><th scope="col" className="px-4 py-3">Nº</th><th scope="col" className="px-4 py-3">Cliente</th>
                    <th scope="col" className="px-4 py-3 text-right">QTD</th><th scope="col" className="px-4 py-3 text-right">R$ UN</th>
                    <th scope="col" className="px-4 py-3 text-right">R$ TT</th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {grupo.pedidos.flatMap(pedido => {
                    const itens = pedido.item_venda.length ? pedido.item_venda : [null]
                    return itens.map((item, indice) => <tr key={`${pedido.id}:${item?.id ?? 'sem-item'}`} className="hover:bg-accent/40">
                      {indice === 0 && <>
                        <td rowSpan={itens.length} className="px-4 py-3 align-top">
                          <Link to={`/vendas/${pedido.id}/romaneio`} state={{ retornoRelatorio: retorno }}
                            className="inline-flex min-h-9 items-center rounded font-semibold text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                            aria-label={`Abrir pedido ${pedido.numero} de ${pedido.cliente?.nome ?? 'cliente indisponível'}`}>#{pedido.numero}</Link>
                          {itens.length > 1 && <span className="block whitespace-nowrap text-xs text-muted-foreground">{moeda.format(Number(pedido.valor_total))}</span>}
                        </td>
                        <td rowSpan={itens.length} className="px-4 py-3 align-top font-medium">
                          {pedido.cliente?.nome ?? 'Cliente indisponível'}
                          {!tenantId && pedido.tenant && <span className="mt-1 block text-xs font-normal text-muted-foreground">{pedido.tenant.nome}</span>}
                        </td>
                      </>}
                      <td className="px-4 py-3 text-right tabular-nums">
                        {item ? quantidade.format(Number(item.quantidade)) : '—'}
                        {item?.produto && <span className="mt-1 block text-xs text-muted-foreground">{item.produto.nome} · {item.produto.unidade}</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{item ? moeda.format(Number(item.preco_unitario)) : '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums">{moeda.format(Number(item?.valor_total ?? pedido.valor_total))}</td>
                    </tr>)
                  })}
                </tbody>
                <tfoot className="border-t border-border bg-muted/40 font-semibold">
                  <tr><th scope="row" colSpan={4} className="px-4 py-3 text-right">Total do dia</th>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{moeda.format(grupo.total)}</td></tr>
                </tfoot>
              </table>
            </div>
          </section>)}
        </>}
    </section>
  )
}
