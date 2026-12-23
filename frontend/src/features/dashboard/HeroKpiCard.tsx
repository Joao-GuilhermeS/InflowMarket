import { variacao, moeda } from './calculations'
import { Wallet } from 'lucide-react'
export function HeroKpiCard({ faturamento, anterior }: { faturamento: number; anterior: number }) {
  const delta = variacao(faturamento, anterior)
  return <section className="dx-card dx-hero" aria-label="Faturamento">
    <span className="dx-hero-icon" aria-hidden="true"><Wallet size={19}/></span>
    <div className="dx-hero-copy"><span className="dx-hero-label">Faturamento</span><strong>{moeda(faturamento)}</strong>
      <small className="dx-hero-delta">{delta === null ? 'Sem base anterior' : (delta > 0 ? '+' : '')+delta.toLocaleString('pt-BR',{maximumFractionDigits:1})+'% vs. período anterior'}</small></div>
  </section>
}
