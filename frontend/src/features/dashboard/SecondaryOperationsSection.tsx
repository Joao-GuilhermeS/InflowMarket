import { DashboardExpensesChart } from './DashboardExpensesChart'
import { DashboardRecentActivity } from './DashboardRecentActivity'
import { DashboardAlerts } from './DashboardAlerts'
import type { DashboardExecutivo } from './calculations'
export function SecondaryOperationsSection({ dados }: { dados: DashboardExecutivo }) {
  return <div className="dx-secondary"><DashboardExpensesChart formas={dados.formasPagamento}/>
    <DashboardRecentActivity itens={dados.movimentacoes}/><DashboardAlerts dados={dados}/></div>
}
