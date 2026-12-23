import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { moeda, type DashboardExecutivo } from './calculations'
import { geometriaColunas, prepararSerie, rotuloRecorte } from './sales-chart-model'

const Canvas = lazy(() => import('./OrthographicCanvas'))
const Fallback = lazy(() => import('./RechartsFallbackSection'))

class CanvasBoundary extends Component<{ children: ReactNode; falhou: () => void }, { erro: boolean }> {
  state = { erro: false }
  static getDerivedStateFromError() { return { erro: true } }
  componentDidCatch() { this.props.falhou() }
  render() { return this.state.erro ? null : this.props.children }
}

export function SalesChart3D({ serie }: { serie: DashboardExecutivo['serieFinanceira'] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [largura,setLargura] = useState(340)
  const [selecionado,setSelecionado] = useState<number | null>(null)
  const [hovered,setHovered] = useState<number | null>(null)
  const [plano,setPlano] = useState(false)
  const [falha,setFalha] = useState(false)
  const [tabela,setTabela] = useState(false)
  const [ocultarZeros,setOcultarZeros] = useState(true)
  const falhou = useCallback(() => { setFalha(true); setPlano(true) }, [])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const medir = () => setLargura(Math.max(240, Math.round(el.getBoundingClientRect().width)))
    medir()
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', medir); return () => window.removeEventListener('resize', medir) }
    const observer = new ResizeObserver(medir)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const pontos = useMemo(() => prepararSerie(serie,largura,ocultarZeros), [serie,largura,ocultarZeros])
  const atual = selecionado === null ? null : pontos[selecionado]
  const pontoHover = hovered === null ? null : pontos[hovered]
  const geometria = useMemo(() => geometriaColunas(largura,pontos.length),[largura,pontos.length])
  const hoverIndex = hovered
  return <section className="dx-card dx-chart-card">
    <div className="dx-chart-head"><div><h2>Evolução financeira</h2><p>Entradas, vendas e lucro por período</p></div>
      {!falha && <button aria-pressed={plano} onClick={() => { setPlano(!plano); setSelecionado(null) }}>{plano ? 'Ver 3D' : 'Ver 2D'}</button>}
    </div>
    <div ref={ref} className="dx-chart-area">
      {!pontos.length ? <p role="status" className="dx-chart-empty">Sem movimentações neste período.</p> :
        plano ? <Suspense fallback={<p>Carregando gráfico…</p>}><Fallback dados={pontos}/></Suspense> :
        <CanvasBoundary falhou={falhou}><Suspense fallback={<div className="dx-chart-loading" role="status">Carregando gráfico…</div>}>
          <Canvas pontos={pontos} largura={largura} selecionado={selecionado} destaque={hovered} selecionar={setSelecionado} selecionarHover={setHovered} falhou={falhou}/>
        </Suspense></CanvasBoundary>}
      {pontoHover && hoverIndex !== null && !plano && <div className="dx-chart-tooltip" aria-hidden="true"
        style={{left:Math.min(Math.max(120,geometria.centros[hoverIndex]),largura-120),top:8}}>
        <span>{rotuloRecorte(pontoHover.dia,pontoHover.fim)}</span>
        <strong>Entradas {moeda(pontoHover.entradas)}</strong>
        <strong>Vendas {moeda(pontoHover.vendas)}</strong>
        <strong>Lucro {moeda(pontoHover.lucro)}</strong>
        <small>{pontoHover.vendas ? `Margem ${((pontoHover.lucro/pontoHover.vendas)*100).toLocaleString('pt-BR',{maximumFractionDigits:1})}%` : 'Margem indisponível'}</small>
      </div>}
    </div>
    <div className="dx-chart-legend dx-financial-legend"><span><i className="dx-entry"/>Entradas / gastos</span><span><i className="dx-sales"/>Vendas</span><span><i className="dx-profit"/>Lucro</span></div>
    {atual && !plano && <p role="status" className="dx-selection">{rotuloRecorte(atual.dia,atual.fim)} · Vendas {moeda(atual.vendas)} · Lucro {moeda(atual.lucro)}</p>}
    <label className="dx-zero-toggle"><input type="checkbox" checked={ocultarZeros} onChange={e=>{setOcultarZeros(e.target.checked);setSelecionado(null)}}/> Ocultar períodos sem movimentação</label>
    <details onToggle={e=>setTabela(e.currentTarget.open)}><summary>Consultar tabela do gráfico</summary>
      {tabela && <Suspense fallback={<p>Carregando tabela…</p>}><Fallback dados={pontos} tabela/></Suspense>}</details>
  </section>
}
