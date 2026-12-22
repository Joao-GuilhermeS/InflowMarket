import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowUpRight, Boxes, Truck } from 'lucide-react'
import { moeda, type DashboardExecutivo } from './calculations'
export function RiskSummaryStrip({ dados }: { dados: DashboardExecutivo }) {
  const itens = [
    {titulo:'Vencidos',valor:moeda(dados.recebiveisVencidos),rota:'/financeiro',icone:AlertTriangle},
    {titulo:'Fornecedores',valor:moeda(dados.contasFornecedores),rota:'/fornecedores?visao=contas',icone:Truck},
    {titulo:'Sem estoque',valor:dados.estoque.zerados.toLocaleString('pt-BR'),rota:'/produtos',icone:Boxes},
  ]
  return <section className="dx-risk" aria-label="Risco imediato">{itens.map(({titulo,valor,rota,icone:Icon})=><Link className="dx-card" key={titulo} to={rota} aria-label={titulo === 'Vencidos' ? 'Recebíveis vencidos' : titulo === 'Sem estoque' ? 'Produtos sem estoque' : 'Consultar fornecedores'}><Icon size={19}/><span><small>{titulo}</small><strong>{valor}</strong></span><ArrowUpRight size={15}/></Link>)}</section>
}
