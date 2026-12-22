import { variacao, moeda } from './calculations'
export function HeroKpiCard({ faturamento, anterior, recebido }: { faturamento: number; anterior: number; recebido: number }) {
  const delta = variacao(faturamento, anterior)
  return <section className="dx-card dx-hero"><div><span className="dx-eyebrow">Faturamento</span><strong>{moeda(faturamento)}</strong>
    <small className={delta !== null && delta < 0 ? 'dx-negative' : 'dx-positive'}>{delta === null ? 'Sem base anterior' : (delta > 0 ? '+' : '')+delta.toLocaleString('pt-BR',{maximumFractionDigits:1})+'% vs. período anterior'}</small></div>
    <span className="dx-received">Recebido no período <b>{moeda(recebido)}</b></span>
  </section>
}
