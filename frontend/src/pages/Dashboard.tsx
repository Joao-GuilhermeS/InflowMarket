import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { supabase } from '../lib/supabase'
import { carregarDashboard, type DashboardLeitura } from '../services/DashboardService'
import { intervaloPadrao, intervaloValido, type Intervalo, type Periodo } from '../features/dashboard/calculations'
import { DashboardHeader } from '../features/dashboard/DashboardHeader'
import { PeriodFilterSheet } from '../features/dashboard/DashboardFilters'
import { HeroKpiCard } from '../features/dashboard/HeroKpiCard'
import { SalesChart3D } from '../features/dashboard/SalesChart3D'
import { RiskSummaryStrip } from '../features/dashboard/RiskSummaryStrip'
import { SecondaryOperationsSection } from '../features/dashboard/SecondaryOperationsSection'
import { exportarRelatorioDashboard } from '../features/dashboard/exportDashboardCsv'
import { moeda } from '../features/dashboard/calculations'
import '../features/dashboard/dashboard.css'

const periodos: Periodo[] = ['hoje','7d','30d','semana','mes','ano','personalizado']
export default function Dashboard() {
  const { usuario, acessoOffline } = useAuth()
  const [params,setParams] = useSearchParams()
  const periodo = periodos.includes(params.get('periodo') as Periodo) ? params.get('periodo') as Periodo : 'mes'
  const padrao = intervaloPadrao(periodo === 'personalizado' ? '30d' : periodo)
  const inicio = params.get('inicio') ?? padrao.inicio
  const fim = params.get('fim') ?? padrao.fim
  const intervalo: Intervalo = useMemo(()=>({periodo,inicio,fim}),[periodo,inicio,fim])
  const [resultado,setResultado] = useState<{ leitura:DashboardLeitura; chave:string } | null>(null)
  const [erro,setErro] = useState('')
  const [revisao,setRevisao] = useState(0)
  const [lojas,setLojas] = useState<{id:string;nome:string}[]>([])
  const [escolha,setEscolha] = useState('')
  const tenantId = usuario?.perfil === 'DESENVOLVEDOR' && !usuario.tenant_id ? escolha || null : usuario?.tenant_id ?? null
  const userId = usuario?.auth_user_id ?? ''
  const valido = intervaloValido(intervalo) && inicio >= '1001-01-01'
  const chave = JSON.stringify([userId,tenantId,intervalo,revisao,acessoOffline])
  const [concluida,setConcluida] = useState('')
  const carregando = valido && concluida !== chave
  const leitura = resultado?.chave === chave ? resultado.leitura : null
  useEffect(()=>{
    if (!usuario || acessoOffline || !navigator.onLine) return
    let ativo=true
    let query=supabase.from('tenant').select('id,nome')
    if (usuario.tenant_id) query=query.eq('id',usuario.tenant_id)
    void query.then(({data})=>{if(ativo && data) setLojas(data as {id:string;nome:string}[])})
    return ()=>{ativo=false}
  },[usuario,acessoOffline])
  useEffect(()=>{
    const controller = new AbortController()
    if (!valido || !userId) return ()=>controller.abort()
    carregarDashboard(tenantId,intervalo,controller.signal,userId).then(leitura=>{
      if (!controller.signal.aborted) { setResultado({leitura,chave}); setErro('') }
    }).catch((e:unknown)=>{
      if (!controller.signal.aborted) { setResultado(null); setErro(e instanceof Error ? e.message : 'Falha ao atualizar o dashboard.') }
    }).finally(()=>{if (!controller.signal.aborted) setConcluida(chave)})
    return ()=>controller.abort()
  },[tenantId,intervalo,valido,chave,userId])
  useEffect(()=>{
    const atualizar=()=>setRevisao(v=>v+1)
    window.addEventListener('online',atualizar)
    window.addEventListener('offline',atualizar)
    return ()=>{window.removeEventListener('online',atualizar);window.removeEventListener('offline',atualizar)}
  },[])
  function mudar(i:Intervalo) { setParams({periodo:i.periodo,inicio:i.inicio,fim:i.fim},{replace:true}) }
  const dados=leitura?.dados
  const opcoes = usuario?.perfil === 'DESENVOLVEDOR' && !usuario.tenant_id ? [{id:'',nome:'Todas as lojas'},...lojas] : lojas
  const loja = opcoes.find(l=>l.id===(tenantId ?? ''))?.nome ?? (tenantId ? 'Loja ativa' : 'Todas as lojas')
  return <div className="dx-page">
    <DashboardHeader loja={loja} lojas={opcoes} selecionarLoja={setEscolha} selecionada={tenantId ?? ''} atualizado={leitura?.atualizadoEm} cache={leitura?.cache ?? false} carregando={carregando} atualizar={()=>setRevisao(v=>v+1)} exportar={()=>{if(leitura) exportarRelatorioDashboard(leitura.dados,intervalo)}}/>
    <PeriodFilterSheet intervalo={intervalo} mudar={mudar}/>
    {!valido && <p role="alert">Informe um intervalo válido com início anterior ou igual ao fim.</p>}
    {erro && !carregando && <div role="alert" className="dx-card">{erro} <button onClick={()=>setRevisao(v=>v+1)}>Tentar novamente</button></div>}
    {carregando && <div className="dx-skeleton" role="status">Carregando indicadores…</div>}
    {dados && <div className="dx-content">
      <div className="dx-overview-grid">
        <div className="dx-overview-side">
          <HeroKpiCard faturamento={dados.faturamento} anterior={dados.faturamentoAnterior}/>
          <div className="dx-period-cards">
            <section className="dx-card dx-period-card">
              <span>Recebido no período</span><strong>{moeda(dados.recebidoPeriodo)}</strong>
            </section>
            <section className="dx-card dx-period-card">
              <span>Compras</span><small>no período</small><strong>{moeda(dados.comprasPeriodo)}</strong>
            </section>
          </div>
        </div>
        <SalesChart3D key={inicio+fim} serie={dados.serieFinanceira}/>
      </div>
      <RiskSummaryStrip dados={dados}/>
      <SecondaryOperationsSection dados={dados} intervalo={intervalo} tenantId={tenantId}/>
    </div>}
  </div>
}
