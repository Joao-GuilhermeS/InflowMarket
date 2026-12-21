import { AlertTriangle } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { DashboardExecutivo } from './calculations'
export function DashboardAlerts({ dados }: { dados: DashboardExecutivo }) {
  const alertas = [
    {n:dados.recebiveisVencidos > 0,t:'Recebíveis vencidos',url:'/financeiro'},
    {n:dados.estoque.zerados > 0,t:'Produtos sem estoque',url:'/produtos'},
    {n:dados.venceHoje > 0,t:'Recebíveis com vencimento hoje',url:'/financeiro'},
  ].filter(a=>a.n)
  return <section className="dx-card"><h2><AlertTriangle size={19}/> Alertas prioritários</h2><p>Posição atual</p>
    {alertas.length ? <div className="dx-alerts">{alertas.map(a=><Link key={a.t} to={a.url}>{a.t} →</Link>)}</div> : <div className="dx-regular">Situação regular</div>}</section>
}
