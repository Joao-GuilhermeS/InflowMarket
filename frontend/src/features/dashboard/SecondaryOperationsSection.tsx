import { DashboardExpensesChart } from './DashboardExpensesChart'
import { DashboardRecentActivity } from './DashboardRecentActivity'
import { DashboardAlerts } from './DashboardAlerts'
import type { DashboardExecutivo, Intervalo } from './calculations'
export function SecondaryOperationsSection({ dados, intervalo, tenantId }: { dados: DashboardExecutivo; intervalo: Intervalo; tenantId: string | null }) {
  return <div className="dx-secondary"><DashboardExpensesChart formas={dados.formasPagamento} intervalo={intervalo} tenantId={tenantId}/>
    <DashboardRecentActivity itens={dados.movimentacoes}/><DashboardAlerts dados={dados}/></div>
}
