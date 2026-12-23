import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { carregarDashboard, type DashboardLeitura } from '../services/DashboardService'
import { intervaloPadrao, intervaloValido, moeda, type Intervalo, type Periodo } from '../features/dashboard/calculations'
import '../features/dashboard/dashboard.css'

const formas = [
  ['DINHEIRO','Dinheiro'],['PIX','Pix'],['CARTAO','Cartão'],['CHEQUE','Cheque'],['TRANSFERENCIA','Transferência'],
] as const
const periodos: Periodo[] = ['hoje','7d','30d','semana','mes','ano','personalizado']
const formatadorDia = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'})

function FiltrosRecebimentos({ inicioInicial, fimInicial, formaInicial, aplicar }: {
  inicioInicial: string; fimInicial: string; formaInicial: string; aplicar: (inicio: string,fim: string,forma: string) => void
}) {
  const [inicio,setInicio] = useState(inicioInicial)
  const [fim,setFim] = useState(fimInicial)
  const [forma,setForma] = useState(formaInicial)
  return <form className="dx-receipts-filters" onSubmit={event=>{event.preventDefault();aplicar(inicio,fim,forma)}}>
    <label>Data inicial<input type="date" required min="1001-01-01" max={fim} value={inicio} onChange={e=>setInicio(e.target.value)}/></label>
    <label>Data final<input type="date" required min={inicio} value={fim} onChange={e=>setFim(e.target.value)}/></label>
    <label>Forma de pagamento<select value={forma} onChange={e=>setForma(e.target.value)}>
      <option value="">Todas as formas</option>{formas.map(([codigo,nome])=><option key={codigo} value={codigo}>{nome}</option>)}
    </select></label>
    <button className="dx-primary" type="submit">Aplicar filtros</button>
  </form>
}

export default function Recebimentos() {
  const { usuario } = useAuth()
  const [params,setParams] = useSearchParams()
  const periodoParametro = periodos.includes(params.get('periodo') as Periodo) ? params.get('periodo') as Periodo : 'personalizado'
  const intervaloPadraoAtual = intervaloPadrao('mes')
  const inicio = params.get('inicio') ?? intervaloPadraoAtual.inicio
  const fim = params.get('fim') ?? intervaloPadraoAtual.fim
  const forma = params.get('forma') ?? ''
  const tenantParam = params.get('tenant')
  const tenantId = usuario?.perfil === 'DESENVOLVEDOR' && !usuario.tenant_id ? tenantParam || null : usuario?.tenant_id ?? null
  const userId = usuario?.auth_user_id ?? ''
  const intervalo: Intervalo = useMemo(()=>({periodo:periodoParametro,inicio,fim}),[periodoParametro,inicio,fim])
  const [resultado,setResultado] = useState<{ leitura: DashboardLeitura; chave: string } | null>(null)
  const [erro,setErro] = useState('')
  const [revisao,setRevisao] = useState(0)
  const [concluida,setConcluida] = useState('')
  const valido = intervaloValido(intervalo) && inicio >= '1001-01-01'
  const chave = JSON.stringify([tenantId,intervalo,revisao])
  const carregando = valido && concluida !== chave
  const leitura = resultado?.chave === chave ? resultado.leitura : null

  useEffect(()=>{
    const controller = new AbortController()
    if (!valido || !userId) return ()=>controller.abort()
    carregarDashboard(tenantId,intervalo,controller.signal,userId).then(leitura=>{
      if (!controller.signal.aborted) { setResultado({leitura,chave}); setErro(''); setConcluida(chave) }
    }).catch((e:unknown)=>{
      if (!controller.signal.aborted) { setResultado(null); setErro(e instanceof Error ? e.message : 'Falha ao carregar os recebimentos.'); setConcluida(chave) }
    })
    return ()=>controller.abort()
  },[tenantId,intervalo,valido,userId,chave])

  function aplicarFiltros(novoInicio: string,novoFim: string,novaForma: string) {
    if (!intervaloValido({...intervalo,periodo:'personalizado',inicio:novoInicio,fim:novoFim})) return
    const proximos = new URLSearchParams({periodo:'personalizado',inicio:novoInicio,fim:novoFim})
    if (novaForma) proximos.set('forma',novaForma)
    if (tenantId) proximos.set('tenant',tenantId)
    setParams(proximos,{replace:true})
  }

  const voltar = new URLSearchParams({periodo:intervalo.periodo,inicio:intervalo.inicio,fim:intervalo.fim})
  if (tenantId) voltar.set('tenant',tenantId)
  const recebimentos = leitura?.dados.recebimentos.filter(p=>
    (!forma || p.forma===forma) &&
    formatadorDia.format(new Date(p.data)) >= inicio &&
    formatadorDia.format(new Date(p.data)) <= fim
  ) ?? []
  const total = recebimentos.reduce((s,p)=>s+Number(p.valor),0)
  const rotuloForma = (codigo: string) => formas.find(([value])=>value===codigo)?.[1] ?? codigo

  return <main className="dx-page dx-receipts">
    <Link className="dx-receipts-back" to={`/dashboard?${voltar.toString()}`}><ArrowLeft size={17}/> Voltar ao Dashboard</Link>
    <header className="dx-header"><div><span className="dx-eyebrow">DASHBOARD EXECUTIVO</span><h1>Recebimentos</h1><p>Movimentações registradas no período selecionado.</p></div>
      <button onClick={()=>setRevisao(v=>v+1)} disabled={carregando}><RefreshCw size={16}/> Atualizar</button>
    </header>
    <section className="dx-card dx-receipts-panel">
      <FiltrosRecebimentos key={params.toString()} inicioInicial={inicio} fimInicial={fim} formaInicial={forma} aplicar={aplicarFiltros}/>
      {!valido && <p role="alert" className="dx-receipts-error">Informe um intervalo de datas válido.</p>}
      {erro && <p role="alert" className="dx-receipts-error">{erro}</p>}
      {carregando ? <p role="status">Carregando recebimentos…</p> : !erro && <>
        <div className="dx-receipts-summary"><span>{recebimentos.length} recebimento{recebimentos.length===1?'':'s'}</span><strong>{moeda(total)}</strong></div>
        {!recebimentos.length ? <p className="dx-empty">Nenhum recebimento encontrado para os filtros selecionados.</p> :
          <div className="dx-table dx-receipts-table"><table><thead><tr><th>Data e hora</th><th>Valor</th><th>Forma</th><th>Chave/conta Pix</th><th>Cliente</th><th>Identificador</th><th>Pedidos abatidos</th></tr></thead>
            <tbody>{recebimentos.map(p=><tr key={p.id}><td>{new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(p.data))}</td>
              <td><strong>{moeda(p.valor)}</strong></td><td>{rotuloForma(p.forma)}</td>
              <td>{p.forma==='PIX' ? p.pixDestino ?? 'Não registrada' : '—'}</td>
              <td>{p.cliente}</td><td>{p.id}</td>
              <td>{p.aplicacoes.length ? p.aplicacoes.map(a=>`#${a.numero} (${moeda(a.valor)})`).join(', ') : p.vendaReferencia == null ? '—' : `#${p.vendaReferencia}`}</td></tr>)}</tbody>
          </table></div>}
      </>}
    </section>
  </main>
}
