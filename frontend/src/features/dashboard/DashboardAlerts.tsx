import { AlertTriangle } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { DashboardExecutivo } from './calculations'
export function DashboardAlerts({ dados }: { dados: DashboardExecutivo }) {
  return <section className="dx-card"><h2><AlertTriangle size={19}/> Alertas prioritários</h2><p>Posição atual</p>
    {dados.venceHoje > 0 ? <Link to="/financeiro">Recebíveis com vencimento hoje →</Link> : <span className="dx-regular">Nenhum recebível vence hoje.</span>}
  </section>
}
