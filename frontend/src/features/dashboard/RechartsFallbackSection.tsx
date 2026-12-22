import { ComposedChart, Bar, Line, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { moeda } from './calculations'
export default function RechartsFallbackSection({ dados, tabela = false }: { dados: {dia:string;total:number;media:number}[]; tabela?:boolean }) {
  if (tabela) return <div className="dx-table"><table><thead><tr><th>Recorte</th><th>Faturamento</th><th>Média móvel</th></tr></thead><tbody>{dados.map(d=><tr key={d.dia}><td>{d.dia}</td><td>{moeda(d.total)}</td><td>{moeda(d.media)}</td></tr>)}</tbody></table></div>
  return <div className="dx-chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={dados}>
    <CartesianGrid vertical={false} stroke="var(--border)"/><XAxis dataKey="dia" tickFormatter={d=>String(d).slice(5)} tick={{fontSize:10}}/>
    <YAxis width={62} tickFormatter={v=>'R$ '+new Intl.NumberFormat('pt-BR',{notation:'compact'}).format(v)} tick={{fontSize:10}}/>
    <Tooltip formatter={v=>moeda(Number(v))}/><Bar dataKey="total" name="Faturamento" fill="#176787"/><Line dataKey="media" name="Média móvel" stroke="#48a9bb" dot={false}/>
  </ComposedChart></ResponsiveContainer></div>
}
