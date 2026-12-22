import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react'
import { moeda, agruparSerie, type DashboardExecutivo, type Intervalo } from './calculations'
const Fallback = lazy(() => import('./RechartsFallbackSection'))

export function SalesChart3D({ intervalo, serie }: { intervalo: Intervalo; serie: DashboardExecutivo['serieVendas'] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [width,setWidth] = useState(340)
  const [selected,setSelected] = useState<number | null>(null)
  const [flat,setFlat] = useState(false)
  const [tabela,setTabela] = useState(false)
  useEffect(()=>{
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(entries=>setWidth(Math.max(300,Math.round(entries[0].contentRect.width))))
    observer.observe(el)
    return ()=>observer.disconnect()
  },[])
  const dados = useMemo(()=>{
    const base = agruparSerie(intervalo,serie)
    const step = Math.max(1,Math.ceil(base.length/(width < 550 ? 6 : 12)))
    const grupos: {dia:string; total:number; media:number}[] = []
    for (let i=0;i<base.length;i+=step) {
      const grupo=base.slice(i,i+step)
      grupos.push({dia:grupo[0].dia,total:grupo.reduce((s,d)=>s+d.total,0),media:0})
    }
    return grupos.map((g,i)=>({...g,media:grupos.slice(Math.max(0,i-2),i+1).reduce((s,d)=>s+d.total,0)/Math.min(3,i+1)}))
  },[intervalo,serie,width])
  const max = Math.max(1,...dados.flatMap(d=>[d.total,d.media]))
  const left=64, bottom=188, top=18, depth=9
  const slot=(width-left-14)/Math.max(1,dados.length)
  const bar=Math.max(3,Math.min(28,(slot-15)/2))
  const y=(v:number)=>bottom-(v/max)*(bottom-top-depth)
  const label=(d:string)=>d.slice(5).split('-').reverse().join('/')
  function desenharColuna(x:number,v:number,color:string,side:string,cap:string) {
    const yy=y(v)
    return <g><rect x={x} y={yy} width={bar} height={Math.max(0,bottom-yy)} fill={color}/>
      <path d={`M ${x+bar} ${yy} l ${depth} -${depth} v ${bottom-yy} l -${depth} ${depth} Z`} fill={side}/>
      <path d={`M ${x} ${yy} l ${depth} -${depth} h ${bar} l -${depth} ${depth} Z`} fill={cap}/></g>
  }
  const atual=selected === null ? null : dados[selected]
  return <section className="dx-card dx-chart-card">
    <div className="dx-chart-head"><div><h2>Evolução das vendas</h2><p>Faturamento por recorte</p></div>
      <button aria-pressed={flat} onClick={()=>{setFlat(!flat);setSelected(null)}}>{flat ? 'Ver 3D' : 'Ver 2D'}</button></div>
    <div ref={ref} className="dx-chart-area">
      {flat ? <Suspense fallback={<p>Carregando gráfico…</p>}><Fallback dados={dados}/></Suspense> :
      <svg viewBox={`0 0 ${width} 220`} width="100%" role="group" aria-label="Gráfico de colunas 3D, faturamento e média móvel">
        {[0,0.5,1].map(f=><g key={f}><line x1={left} x2={width-8} y1={y(max*f)} y2={y(max*f)} stroke="var(--border)" strokeDasharray="3 4"/>
          <text x={left-5} y={y(max*f)+4} textAnchor="end" fontSize="10" fill="var(--muted-foreground)">{'R$ '+new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1}).format(max*f)}</text></g>)}
        {dados.map((d,i)=>{
          const x=left+i*slot+(slot-2*bar-depth)/2
          return <g key={d.dia} role="button" tabIndex={0} aria-label={label(d.dia)+' · '+moeda(d.total)} aria-pressed={selected===i}
            onClick={()=>setSelected(i)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(i)}}} style={{cursor:'pointer',opacity:selected===null||selected===i?1:0.55}}>
            <rect x={left+i*slot} y={top} width={slot} height={bottom-top+25} fill="transparent"/>
            {d.media>0 && desenharColuna(x+bar+depth,d.media,'#48a9bb','#267b8a','#8bd4df')}
            {d.total>0 && desenharColuna(x,d.total,'#176787','#104b66','#4a9db5')}
            <text x={left+(i+0.5)*slot} y={bottom+19} textAnchor="middle" fontSize="10" fill="var(--muted-foreground)">{label(d.dia)}</text>
          </g>
        })}
      </svg>}
    </div>
    {!serie.length && <p role="status">Sem vendas neste período.</p>}
    <div className="dx-chart-legend"><span><i/>Faturamento</span><span><i/>Média móvel</span></div>
    {atual && !flat && <p role="status" className="dx-selection">{label(atual.dia)} · {moeda(atual.total)} · Média {moeda(atual.media)}</p>}
    <details onToggle={e=>setTabela(e.currentTarget.open)}><summary>Consultar tabela do gráfico</summary>{tabela && <Suspense fallback={<p>Carregando tabela…</p>}><Fallback dados={dados} tabela/></Suspense>}</details>
  </section>
}
