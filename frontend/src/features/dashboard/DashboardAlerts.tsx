import { Link } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import type { DashboardExecutivo } from './calculations'
export function DashboardAlerts({ dados }: { dados: DashboardExecutivo }) {
  return <section className="dx-card"><h2><AlertTriangle size={19}/> Alertas prioritários</h2><p>Posição atual</p>
    {dados.venceHoje > 0 ? <Link to="/financeiro">Recebíveis com vencimento hoje →</Link> : <span className="dx-regular">Nenhum recebível vence hoje.</span>}
    <div className="dx-related"><Link to="/produtos">Ver produtos</Link><Link to="/financeiro">Ver contas a receber</Link><Link to="/fornecedores?visao=contas">Consultar fornecedores</Link></div>
  </section>
}
