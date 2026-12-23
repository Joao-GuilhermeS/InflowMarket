import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import { useNavigate } from 'react-router-dom'
import { moeda } from './calculations'
import type { DashboardExecutivo, Intervalo } from './calculations'
const cores = ['#1689d8','#6366f1','#a78bfa','#14b8a6','#eab308']
const nomes: Record<string,string> = {PIX:'Pix',DINHEIRO:'Dinheiro',CARTAO:'Cartão',TRANSFERENCIA:'Transferência',CHEQUE:'Cheque'}
export function DashboardExpensesChart({ formas, intervalo, tenantId }: {
  formas: DashboardExecutivo['formasPagamento']; intervalo: Intervalo; tenantId: string | null
}) {
  const navigate = useNavigate()
  function abrirRecebimentos(forma: string) {
    const params = new URLSearchParams({periodo:intervalo.periodo,inicio:intervalo.inicio,fim:intervalo.fim,forma})
    if (tenantId) params.set('tenant',tenantId)
    navigate(`/recebimentos?${params.toString()}`)
  }
  const total = formas.reduce((s,f)=>s+Math.round(Number(f.total)*100),0)/100
  return <section className="dx-card"><h2>Formas de pagamento</h2><p>Recebimentos no período</p>
    {!total ? <div className="dx-empty">Nenhum recebimento no período.</div> : <div className="dx-payment">
      <div className="dx-donut"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={formas} dataKey="total" nameKey="forma" innerRadius="65%" outerRadius="90%" onClick={f=>abrirRecebimentos(String(f.name))} cursor="pointer">
        {formas.map((f,i)=><Cell key={f.forma} fill={cores[i%cores.length]}/>)}</Pie><Tooltip formatter={v=>moeda(Number(v))}/></PieChart></ResponsiveContainer><div><small>Total</small><strong>{moeda(total)}</strong></div></div>
      <div className="dx-legend">{formas.map((f,i)=><button key={f.forma} onClick={()=>abrirRecebimentos(f.forma)} aria-label={`Ver recebimentos por ${nomes[f.forma]??f.forma}`}><i style={{background:cores[i%cores.length]}}/>{nomes[f.forma]??f.forma}<span>{moeda(f.total)} · {(f.total/total*100).toFixed(1)}%</span></button>)}</div>
    </div>}</section>
}
