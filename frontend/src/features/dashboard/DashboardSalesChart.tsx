import { useState } from 'react'
import { ComposedChart, Bar, Cell, Line, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { agruparSerie, type DashboardExecutivo, type Intervalo } from './calculations'
import { moeda } from './calculations'
export function DashboardSalesChart({ intervalo, serie }: { intervalo: Intervalo; serie: DashboardExecutivo['serieVendas'] }) {
  const [selecionado,setSelecionado] = useState('')
  const dados = agruparSerie(intervalo,serie).map((p,i,arr) => ({...p,media:Math.round(arr.slice(Math.max(0,i-2),i+1).reduce((s,x)=>s+x.total,0)/Math.min(i+1,3)*100)/100}))
  return <section className="dx-card dx-sales"><h2>Evolução das vendas</h2><p>Faturamento no período</p>
    {!serie.length ? <div className="dx-empty">Sem vendas neste período.</div> : <div className="dx-chart"><ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={dados} onClick={s => { if (s?.activeLabel) setSelecionado(String(s.activeLabel)) }}>
        <defs><linearGradient id="dxGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6366f1"/><stop offset="100%" stopColor="#1689d8"/></linearGradient></defs>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4"/><XAxis dataKey="dia" tickFormatter={d=>String(d).slice(5).split('-').reverse().join('/')} tick={{fontSize:11,fill:'var(--muted-foreground)'}} minTickGap={25}/>
        <YAxis tickFormatter={v=>'R$ '+new Intl.NumberFormat('pt-BR',{notation:'compact'}).format(v)} width={72} tick={{fontSize:11,fill:'var(--muted-foreground)'}}/>
        <Tooltip formatter={v=>moeda(Number(v))}/><Legend/><Bar dataKey="total" name="Faturamento" fill="url(#dxGradient)" radius={[5,5,0,0]}>{dados.map(d=><Cell key={d.dia} fill={selecionado===d.dia?'#a78bfa':'url(#dxGradient)'}/>)}</Bar><Line dataKey="media" name="Média móvel" stroke="#a78bfa" strokeWidth={2} dot={false}/>
      </ComposedChart></ResponsiveContainer></div>}
    {selecionado && <small>Selecionado {selecionado} · {moeda(dados.find(d=>d.dia===selecionado)?.total ?? 0)}</small>}
    <details><summary>Consultar tabela do gráfico</summary><div className="dx-table"><table><thead><tr><th>Data</th><th>Faturamento</th><th>Média</th></tr></thead><tbody>{dados.map(d=><tr key={d.dia}><td>{d.dia}</td><td>{moeda(d.total)}</td><td>{moeda(d.media)}</td></tr>)}</tbody></table></div></details>
  </section>
}
