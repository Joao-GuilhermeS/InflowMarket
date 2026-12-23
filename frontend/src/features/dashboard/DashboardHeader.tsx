import { useState } from 'react'
import { RefreshCw, Plus, Store, ChevronDown, FileText, Download } from 'lucide-react'
import { Link } from 'react-router-dom'
import { DashboardDialog } from './DashboardDialog'

export function DashboardHeader({ loja, lojas, selecionarLoja, selecionada, atualizado, cache, atualizar, carregando, exportar }: {
  loja: string; lojas: {id: string; nome: string}[]; selecionarLoja: (id: string) => void; selecionada: string
  atualizado?: string; cache: boolean; atualizar: () => void; carregando: boolean; exportar: () => void
}) {
  const [aberto,setAberto] = useState(false)
  const data = atualizado && !Number.isNaN(Date.parse(atualizado)) ? new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(atualizado)) : ''
  return <header className="dx-header">
    <div><span className="dx-eyebrow">Visão geral da operação</span><h1>Dashboard executivo</h1>
      {data && <small role="status">{cache ? 'Dados em cache' : 'Atualizado'} · {data}</small>}</div>
    <div className="dx-actions">
      <button onClick={()=>setAberto(true)} aria-haspopup="dialog"><Store size={17}/><span>{loja}</span><ChevronDown size={14}/></button>
      <button onClick={atualizar} disabled={carregando} aria-label="Atualizar dados"><RefreshCw size={17}/></button>
      <button className="dx-primary" onClick={exportar} disabled={carregando}><Download size={17}/> Exportar Relatório</button>
      <Link to="/relatorio-diario"><FileText size={17}/> Relatório diário</Link>
      <Link className="dx-primary" to="/pdv"><Plus size={17}/> Nova venda</Link>
    </div>
    <DashboardDialog aberto={aberto} fechar={()=>setAberto(false)} titulo="Loja ativa">
      {lojas.length > 1 ? <div className="dx-store-list">{lojas.map(l=><button key={l.id} aria-pressed={selecionada===l.id} onClick={()=>{selecionarLoja(l.id);setAberto(false)}}>{l.nome}</button>)}</div> : <p>{loja}</p>}
    </DashboardDialog>
  </header>
}
