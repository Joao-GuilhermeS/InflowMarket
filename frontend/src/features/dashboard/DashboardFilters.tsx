import { intervaloPadrao, type Intervalo, type Periodo } from './calculations'
export function DashboardFilters({ intervalo, mudar }: { intervalo: Intervalo; mudar: (i: Intervalo) => void }) {
  const opcoes: [Periodo,string][] = [['hoje','Hoje'],['semana','Esta semana'],['mes','Este mês'],['ano','Este ano'],['personalizado','Personalizado']]
  return <section className="dx-filters" aria-label="Período"><div className="dx-tabs">{opcoes.map(([p,n]) => <button key={p} aria-pressed={intervalo.periodo===p} onClick={() => mudar(p==='personalizado' ? {...intervalo,periodo:p} : intervaloPadrao(p))}>{n}</button>)}</div>
    <label>Início <input type="date" value={intervalo.inicio} onChange={e => mudar({...intervalo,periodo:'personalizado',inicio:e.target.value})}/></label>
    <label>Fim <input type="date" value={intervalo.fim} onChange={e => mudar({...intervalo,periodo:'personalizado',fim:e.target.value})}/></label></section>
}
