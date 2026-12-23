import { useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { intervaloPadrao, intervaloValido, type Intervalo, type Periodo } from './calculations'
import { DashboardDialog } from './DashboardDialog'

export function PeriodFilterSheet({ intervalo, mudar }: { intervalo: Intervalo; mudar: (i: Intervalo) => void }) {
  const [aberto,setAberto] = useState(false)
  const [rascunho,setRascunho] = useState(intervalo)
  const opcoes: [Exclude<Periodo,'personalizado'>,string][] = [['hoje','Hoje'],['semana','Esta semana'],['mes','Este mês']]
  return <section className="dx-filters" aria-label="Período">
    <div className="dx-tabs">{opcoes.map(([p,n]) => <button key={p} aria-pressed={intervalo.periodo===p} onClick={() => mudar(intervaloPadrao(p))}>{n}</button>)}</div>
    <button className="dx-period" aria-haspopup="dialog" aria-pressed={intervalo.periodo==='personalizado'} onClick={() => { setRascunho({...intervalo,periodo:'personalizado'}); setAberto(true) }}><CalendarDays size={17}/> Período</button>
    <DashboardDialog aberto={aberto} fechar={() => setAberto(false)} titulo="Selecionar período">
      <form onSubmit={e => { e.preventDefault(); if (intervaloValido(rascunho) && rascunho.inicio >= '1001-01-01') { mudar(rascunho); setAberto(false) } }}>
        <label>Data inicial<input required type="date" min="1001-01-01" value={rascunho.inicio} onChange={e=>setRascunho({...rascunho,inicio:e.target.value})}/></label>
        <label>Data final<input required type="date" min={rascunho.inicio || '1001-01-01'} value={rascunho.fim} onChange={e=>setRascunho({...rascunho,fim:e.target.value})}/></label>
        <button className="dx-primary" disabled={!intervaloValido(rascunho)}>Aplicar período</button>
      </form>
    </DashboardDialog>
  </section>
}
