import { useEffect, useRef } from 'react'
import { geometriaColunas, rotuloRecorte, type SalesChartPoint } from './sales-chart-model'
import { moeda } from './calculations'

export default function OrthographicCanvas({ pontos, largura, selecionado, destaque, selecionar, selecionarHover, falhou }: {
  pontos: SalesChartPoint[]; largura: number; selecionado: number | null; destaque: number | null
  selecionar: (i: number) => void; selecionarHover: (i: number | null) => void; falhou: () => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const altura = 228
  const g = geometriaColunas(largura, pontos.length)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) { falhou(); return }
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(largura * dpr)
    canvas.height = Math.round(altura * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const estilo = getComputedStyle(canvas)
    const texto = estilo.color
    const grade = estilo.getPropertyValue('--border').trim() || 'rgba(255,255,255,0.05)'
    const fundo = 192, topo = 16, profundidade = 5, subida = 4
    const max = Math.max(1, ...pontos.flatMap(p => [p.vendas,p.entradas,p.lucro]))
    const min = Math.min(0,...pontos.map(p=>p.lucro))
    const y = (v: number) => topo + (max-v)/(max-min)*(fundo-topo-subida)
    const zero = y(0)
    ctx.font = '11px system-ui, sans-serif'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = texto
    ctx.strokeStyle = grade
    for (const f of [0, 0.5, 1]) {
      const valor = min + (max-min)*f
      const yy = y(valor)
      ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(g.esquerda, yy); ctx.lineTo(g.direita, yy); ctx.stroke()
      ctx.textAlign = 'right'
      ctx.fillText('R$ '+new Intl.NumberFormat('pt-BR',{notation:'compact', maximumFractionDigits:1}).format(valor), g.esquerda-5, yy)
    }
    ctx.setLineDash([])
    pontos.forEach((p, i) => {
      const centro = g.centros[i]
      const ativo = destaque === i || (destaque === null && selecionado === i)
      ctx.globalAlpha = destaque !== null || selecionado !== null
        ? ativo ? 1 : 0.48
        : 1
      const larguraBarra = Math.max(2,(g.frente-4)/3)
      const gap = 2
      const barras = [
        {valor:p.entradas,cor:'#f59e0b',escuro:'#92400e',claro:'#fcd34d'},
        {valor:p.vendas,cor:'#2563eb',escuro:'#1e40af',claro:'#93c5fd'},
        {valor:p.lucro,cor:'#14b8a6',escuro:'#0f766e',claro:'#99f6e4'},
      ]
      barras.forEach((barra,j) => {
        if (barra.valor === 0) return
        const x = centro-g.frente/2+j*(larguraBarra+gap)
        const valorY = y(barra.valor)
        const superior = Math.min(zero,valorY)-(ativo?2:0)
        const inferior = Math.max(zero,valorY)-(ativo?2:0)
        ctx.save()
        ctx.shadowColor = ativo ? `${barra.cor}99` : `${barra.cor}44`
        ctx.shadowBlur = ativo ? 14 : 7
        ctx.shadowOffsetY = 3
        const gradiente = ctx.createLinearGradient(0,superior,0,inferior)
        gradiente.addColorStop(0,barra.cor)
        gradiente.addColorStop(1,barra.escuro)
        ctx.fillStyle = gradiente
        ctx.fillRect(x,superior,larguraBarra,Math.max(1,inferior-superior))
        ctx.restore()
        ctx.beginPath(); ctx.moveTo(x+larguraBarra,superior); ctx.lineTo(x+larguraBarra+profundidade,superior-subida)
        ctx.lineTo(x+larguraBarra+profundidade,inferior-subida); ctx.lineTo(x+larguraBarra,inferior); ctx.closePath()
        const lateral = ctx.createLinearGradient(x+larguraBarra,superior,x+larguraBarra+profundidade,inferior)
        lateral.addColorStop(0,barra.escuro); lateral.addColorStop(1,'#1e1b4b')
        ctx.fillStyle = lateral; ctx.fill()
        ctx.beginPath(); ctx.moveTo(x,superior); ctx.lineTo(x+profundidade,superior-subida)
        ctx.lineTo(x+larguraBarra+profundidade,superior-subida); ctx.lineTo(x+larguraBarra,superior); ctx.closePath()
        ctx.fillStyle = barra.claro; ctx.fill()
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1
        ctx.beginPath(); ctx.moveTo(x+0.5,superior+0.5); ctx.lineTo(x+larguraBarra-0.5,superior+0.5); ctx.stroke()
      })
      ctx.globalAlpha = 1
      ctx.textAlign = 'center'; ctx.fillStyle = texto
      const rotulo = p.dia === p.fim ? rotuloRecorte(p.dia) : p.dia.slice(5).split('-').reverse().join('/')
      ctx.fillText(rotulo, centro+profundidade/2, fundo+19)
    })
    return () => { canvas.width = 0; canvas.height = 0 }
  }, [pontos, largura, selecionado, destaque, falhou, g.esquerda, g.direita, g.frente, g.centros])
  return <div className="dx-canvas-wrap">
    <canvas ref={ref} width={largura} height={altura} aria-hidden="true" style={{width:'100%',height:altura}}/>
    {pontos.map((p,i) => <button key={p.dia} className="dx-canvas-hit" type="button"
      style={{left:g.centros[i]-Math.max(24,g.frente)/2, width:Math.max(24,g.frente)+8}}
      aria-label={`${rotuloRecorte(p.dia,p.fim)} · Entradas ${moeda(p.entradas)} · Vendas ${moeda(p.vendas)} · Lucro ${moeda(p.lucro)} · Margem ${p.vendas ? `${(p.lucro/p.vendas*100).toLocaleString('pt-BR',{maximumFractionDigits:1})}%` : 'indisponível'}`} aria-pressed={selecionado===i}
      onMouseEnter={()=>selecionarHover(i)} onMouseLeave={()=>selecionarHover(null)}
      onFocus={()=>selecionarHover(i)} onBlur={()=>selecionarHover(null)} onClick={()=>selecionar(i)} />)}
  </div>
}
