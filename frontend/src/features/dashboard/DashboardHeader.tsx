import { Link } from 'react-router-dom'
import { RefreshCw, Plus, FileText } from 'lucide-react'
export function DashboardHeader({ loja, atualizado, atualizar, carregando }: { loja: string; atualizado?: string; atualizar: () => void; carregando: boolean }) {
  return <header className="dx-header"><div><span className="dx-eyebrow">InflowMarket · {loja}</span><h1>Dashboard executivo</h1><p>Visão geral da operação</p>
    {atualizado && <small>Atualizado às {new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(new Date(atualizado))}</small>}</div>
    <div className="dx-actions"><button onClick={atualizar} disabled={carregando} aria-label="Atualizar dados"><RefreshCw size={17}/></button><Link to="/relatorio-diario"><FileText size={17}/> Relatório diário</Link><Link className="dx-primary" to="/pdv"><Plus size={17}/> Nova venda</Link></div></header>
}
