import { BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { moeda } from './calculations'
import { rotuloRecorte, type SalesChartPoint } from './sales-chart-model'
export default function RechartsFallbackSection({ dados, tabela = false }: { dados: SalesChartPoint[]; tabela?: boolean }) {
  if (tabela) return <div className="dx-table"><table><thead><tr><th>Recorte</th><th>Entradas / gastos</th><th>Vendas</th><th>Lucro</th><th>Margem</th></tr></thead><tbody>
    {dados.map(d=><tr key={d.dia}><td>{rotuloRecorte(d.dia,d.fim)}</td><td>{moeda(d.entradas)}</td><td>{moeda(d.vendas)}</td><td>{moeda(d.lucro)}</td><td>{d.vendas ? `${(d.lucro/d.vendas*100).toLocaleString('pt-BR',{maximumFractionDigits:1})}%` : '—'}</td></tr>)}
  </tbody></table></div>
  return <div className="dx-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={dados}>
    <defs><linearGradient id="dxFallbackGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2563EB"/><stop offset="100%" stopColor="#6366F1"/></linearGradient></defs>
    <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.05)" strokeDasharray="3 4"/><XAxis dataKey="dia" tickFormatter={d=>rotuloRecorte(String(d))} tick={{fontSize:10,fill:'#aab2c8'}}/>
    <YAxis width={62} tickFormatter={v=>'R$ '+new Intl.NumberFormat('pt-BR',{notation:'compact'}).format(v)} tick={{fontSize:10,fill:'#aab2c8'}}/>
    <Tooltip formatter={(v,n,_item,_index,entry)=> {
      const primeiro = Array.isArray(entry) ? entry[0] : entry
      const ponto = primeiro && 'payload' in primeiro ? primeiro.payload as SalesChartPoint : undefined
      const nome = String(n)
      const margem = ponto?.vendas ? ` · margem ${(ponto.lucro/ponto.vendas*100).toLocaleString('pt-BR',{maximumFractionDigits:1})}%` : ''
      return [moeda(Number(v)),nome==='Lucro' ? `Lucro${margem}` : nome]
    }}/>
    <Bar isAnimationActive={false} dataKey="entradas" name="Entradas / gastos" fill="#f59e0b" maxBarSize={24} radius={[3,3,0,0]}/>
    <Bar isAnimationActive={false} dataKey="vendas" name="Vendas" fill="url(#dxFallbackGradient)" maxBarSize={24} radius={[3,3,0,0]}/>
    <Bar isAnimationActive={false} dataKey="lucro" name="Lucro" fill="#14b8a6" maxBarSize={24} radius={[3,3,0,0]}/>
  </BarChart></ResponsiveContainer></div>
}
