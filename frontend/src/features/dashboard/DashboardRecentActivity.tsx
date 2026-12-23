import { Activity, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { moeda } from './calculations'
import type { DashboardExecutivo } from './calculations'
const rota = {
  venda: (id: string) => `/movimentacoes/venda/${id}`,
  entrada: (id: string) => `/movimentacoes/entrada/${id}`,
  recebimento: (id: string) => `/movimentacoes/recebimento/${id}`,
  pagamento: (id: string) => `/movimentacoes/pagamento-fornecedor/${id}`,
}
const nomes = {venda:'Venda',entrada:'Entrada de mercadoria',recebimento:'Recebimento',pagamento:'Pagamento a fornecedor'}
export function DashboardRecentActivity({ itens }: { itens: DashboardExecutivo['movimentacoes'] }) {
  return <section className="dx-card"><header className="flex items-center justify-between gap-3"><h2><Activity size={19}/> Últimas movimentações</h2><Link className="text-sm font-medium text-primary hover:underline" to="/movimentacoes">Ver todas</Link></header>
    {!itens.length && <p>Sem movimentações.</p>}
    <div className="dx-activity">{itens.map(i=><Link key={i.tipo+i.id} to={rota[i.tipo](i.id)}><ArrowUpRight size={16}/><span><b>{nomes[i.tipo]}</b><small>{i.nome} · {new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(i.data))}</small></span><strong>{moeda(i.valor)}</strong></Link>)}</div></section>
}
