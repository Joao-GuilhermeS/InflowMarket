import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowUpRight, Boxes, ShoppingBag, Truck, Users, Wallet } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { moeda, type DashboardSummary } from './calculations'

export interface IndicatorGroup {
  titulo: 'Posição atual' | 'Movimento do período'
  descricao: string
  indicadores: { titulo: string; valor: string; icone: LucideIcon; alerta?: boolean; rota?: string; detalhe?: string }[]
}

function Indicador({ item }: { item: IndicatorGroup['indicadores'][number] }) {
  const Icon = item.icone
  const conteudo = <><span className={'dx-indicator-icon'+(item.alerta ? ' dx-indicator-alert' : '')}><Icon size={18}/></span>
    <span className="dx-indicator-copy"><span>{item.titulo}</span><strong>{item.valor}</strong>{item.detalhe && <small>{item.detalhe}</small>}</span>
    {item.rota && <ArrowUpRight className="dx-indicator-arrow" size={15}/>}</>
  return item.rota
    ? <Link className="dx-indicator" to={item.rota}>{conteudo}</Link>
    : <div className="dx-indicator">{conteudo}</div>
}

export function RiskSummaryStrip({ dados }: { dados: DashboardSummary }) {
  const grupos: IndicatorGroup[] = [
    { titulo:'Posição atual', descricao:'Saldo e situação de hoje', indicadores:[
      {titulo:'Vencidos (atraso)',valor:moeda(dados.recebiveisVencidos),icone:AlertTriangle,alerta:dados.recebiveisVencidos > 0,rota:'/financeiro?status=atraso'},
      {titulo:'A receber (aberto)',valor:moeda(dados.saldoReceber),icone:Wallet,rota:'/financeiro'},
      {titulo:'Fornecedores (a pagar)',valor:moeda(dados.contasFornecedores),icone:Truck,detalhe:'Saldo em aberto',rota:'/fornecedores?visao=contas'},
      {titulo:'Produtos zerados',valor:dados.estoque.zerados.toLocaleString('pt-BR'),icone:Boxes,alerta:dados.estoque.zerados > 0,rota:'/produtos?estoque=zerados'},
      {titulo:'Clientes ativos',valor:dados.clientesAtivos?.toLocaleString('pt-BR') ?? 'Indisponível',icone:Users},
    ]},
    { titulo:'Movimento do período', descricao:'Conforme as datas selecionadas', indicadores:[
      {titulo:'Compras no período',valor:moeda(dados.comprasPeriodo),icone:ShoppingBag},
    ]},
  ]
  const extras = [grupos[0].indicadores[4], grupos[1].indicadores[0]]
  return <section className="dx-indicators dx-card" aria-label="Indicadores">
    <div className="dx-group-heading"><h2>{grupos[0].titulo}</h2><p>{grupos[0].descricao}</p></div>
    <div className="dx-indicator-grid">{grupos[0].indicadores.slice(0,4).map(i=><Indicador key={i.titulo} item={i}/>)}
      <div className="dx-client-desktop"><Indicador item={extras[0]}/></div>
    </div>
    <div className="dx-movement-desktop">
      <div className="dx-group-heading"><h2>{grupos[1].titulo}</h2><p>{grupos[1].descricao}</p></div>
      <Indicador item={extras[1]}/>
    </div>
    <details className="dx-extra-mobile"><summary>Ver mais indicadores</summary>
      <div className="dx-indicator-grid"><Indicador item={extras[0]}/></div>
      <div className="dx-group-heading"><h2>{grupos[1].titulo}</h2><p>{grupos[1].descricao}</p></div>
      <div className="dx-indicator-grid"><Indicador item={extras[1]}/></div>
    </details>
  </section>
}
