import type { LucideIcon } from 'lucide-react'
import { variacao, moeda } from './calculations'
export function DashboardKpiCard({ titulo, valor, anterior, numero, destaque, icone: Icone }: { titulo: string; valor: number; anterior?: number; numero?: boolean; destaque?: boolean; icone: LucideIcon }) {
  const v = anterior === undefined ? undefined : variacao(valor,anterior)
  return <article className={'dx-card dx-kpi'+(destaque?' dx-highlight':'')}><div className="dx-kpi-title"><span>{titulo}</span><Icone size={19}/></div>
    <strong>{numero ? valor.toLocaleString('pt-BR') : moeda(valor)}</strong>
    {v !== undefined && <small>{v === null ? 'Sem base anterior' : `${v > 0 ? '+' : ''}${v.toLocaleString('pt-BR',{maximumFractionDigits:1})}% vs. período anterior`}</small>}</article>
}
