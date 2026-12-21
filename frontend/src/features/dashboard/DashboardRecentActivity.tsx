import { Activity, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { moeda } from './calculations'
import type { DashboardExecutivo } from './calculations'
const rotas = {venda:'/vendas',entrada:'/fornecedores?visao=historico',recebimento:'/financeiro',pagamento:'/fornecedores?visao=contas'}
const nomes = {venda:'Venda',entrada:'Entrada de mercadoria',recebimento:'Recebimento',pagamento:'Pagamento a fornecedor'}
export function DashboardRecentActivity({ itens }: { itens: DashboardExecutivo['movimentacoes'] }) {
  return <section className="dx-card"><h2><Activity size={19}/> Últimas movimentações</h2>
    {!itens.length && <p>Sem movimentações.</p>}
    <div className="dx-activity">{itens.map(i=><Link key={i.tipo+i.id} to={rotas[i.tipo]}><ArrowUpRight size={16}/><span><b>{nomes[i.tipo]}</b><small>{i.nome} · {new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(i.data))}</small></span><strong>{moeda(i.valor)}</strong></Link>)}</div></section>
}
