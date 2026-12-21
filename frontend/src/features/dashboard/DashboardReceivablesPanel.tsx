import { Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { moeda } from './calculations'
import type { DashboardExecutivo } from './calculations'
export function DashboardReceivablesPanel({ dados }: { dados: DashboardExecutivo }) {
  return <section className="dx-card"><h2><Wallet size={19}/> Contas a receber</h2><p>Posição atual</p>
    <dl className="dx-list">{[['Saldo em aberto',moeda(dados.saldoReceber)],['Vencido',moeda(dados.recebiveisVencidos)],['Vence hoje',moeda(dados.venceHoje)],['Próximos 7 dias',moeda(dados.proximos7)],['Clientes devedores',dados.devedores]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <Link to="/financeiro">Ver contas a receber →</Link></section>
}
