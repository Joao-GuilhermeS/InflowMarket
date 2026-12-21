import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { DollarSign, ShoppingCart, Receipt } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { supabase } from '../lib/supabase'
import { carregarDashboard } from '../services/DashboardService'
import { intervaloPadrao, intervaloValido, ticket, moeda, type DashboardExecutivo, type Periodo, type Intervalo } from '../features/dashboard/calculations'
import { DashboardHeader } from '../features/dashboard/DashboardHeader'
import { DashboardFilters } from '../features/dashboard/DashboardFilters'
import { DashboardKpiCard } from '../features/dashboard/DashboardKpiCard'
import { DashboardSalesChart } from '../features/dashboard/DashboardSalesChart'
import { DashboardExpensesChart } from '../features/dashboard/DashboardExpensesChart'
import { DashboardInventoryPanel } from '../features/dashboard/DashboardInventoryPanel'
import { DashboardReceivablesPanel } from '../features/dashboard/DashboardReceivablesPanel'
import { DashboardRecentActivity } from '../features/dashboard/DashboardRecentActivity'
import { DashboardAlerts } from '../features/dashboard/DashboardAlerts'
import '../features/dashboard/dashboard.css'

const periodos: Periodo[] = ['hoje','semana','mes','ano','personalizado']
export default function Dashboard() {
  const { usuario } = useAuth()
  const [params,setParams] = useSearchParams()
  const periodo = periodos.includes(params.get('periodo') as Periodo) ? params.get('periodo') as Periodo : 'mes'
  const padrao = periodo === 'personalizado' ? intervaloPadrao('mes') : intervaloPadrao(periodo)
  const inicio = params.get('inicio') ?? padrao.inicio
  const fim = params.get('fim') ?? padrao.fim
  const intervalo: Intervalo = useMemo(()=>({periodo,inicio,fim}),[periodo,inicio,fim])
  const [resultado,setResultado] = useState<{ dados: DashboardExecutivo; tenant: string | null; intervalo: Intervalo } | null>(null)
  const [erro,setErro] = useState('')
  const [revisao,setRevisao] = useState(0)
  const [loja,setLoja] = useState('')
  const tenantId = usuario?.tenant_id ?? null
  const dados = resultado?.tenant === tenantId ? resultado.dados : null
  const desatualizado = !!dados && (resultado?.intervalo.inicio !== inicio || resultado?.intervalo.fim !== fim)
  const valido = intervaloValido(intervalo) && inicio >= '1001-01-01'
  const chave = JSON.stringify([tenantId,intervalo,revisao])
  const [concluida,setConcluida] = useState('')
  const carregando = valido && concluida !== chave
  useEffect(()=>{
    if (!tenantId) return
    let ativo = true
    supabase.from('tenant').select('nome').eq('id',tenantId).single().then(({data})=>{if (ativo) setLoja(data?.nome ?? '')})
    return ()=>{ativo=false}
  },[tenantId])
  useEffect(()=>{
    const controller = new AbortController()
    if (!valido) return ()=>controller.abort()
    carregarDashboard(tenantId,intervalo,controller.signal).then(d=>{
      if (!controller.signal.aborted) { setResultado({dados:d,tenant:tenantId,intervalo}); setErro('') }
    }).catch((e: unknown)=>{
      if (!controller.signal.aborted) setErro(e instanceof Error ? e.message : 'Falha ao atualizar o dashboard.')
    }).finally(()=>{if (!controller.signal.aborted) setConcluida(chave)})
    return ()=>controller.abort()
  },[tenantId,intervalo,valido,chave])
  function mudar(i: Intervalo) {
    setParams({periodo:i.periodo,inicio:i.inicio,fim:i.fim},{replace:true})
  }
  return <div className="dx-page">
    <DashboardHeader loja={loja || (tenantId ? 'Loja atual' : 'Todas as lojas')} atualizado={dados?.atualizadoEm} carregando={carregando} atualizar={()=>setRevisao(v=>v+1)}/>
    <DashboardFilters intervalo={intervalo} mudar={mudar}/>
    {!valido && <p role="alert">Informe um intervalo válido com início anterior ou igual ao fim.</p>}
    {erro && <div role="alert" className="dx-card">Não foi possível atualizar. {dados && 'Os dados exibidos podem estar desatualizados.'} <button onClick={()=>setRevisao(v=>v+1)}>Tentar novamente</button></div>}
    {carregando && !dados && <div className="dx-skeleton" role="status">Carregando indicadores…</div>}
    {desatualizado && <p role="status">Exibindo dados do período anterior enquanto a atualização não estiver disponível.</p>}
    {dados && valido && <div className="dx-grid" aria-busy={carregando}>
      <div className="dx-main-kpis">
        <DashboardKpiCard titulo="Faturamento" valor={dados.faturamento} anterior={dados.faturamentoAnterior} icone={DollarSign} destaque/>
        <div className="dx-two"><DashboardKpiCard titulo="Vendas" valor={dados.quantidadeVendas} anterior={dados.quantidadeVendasAnterior} numero icone={ShoppingCart}/>
        <DashboardKpiCard titulo="Ticket médio" valor={ticket(dados.faturamento,dados.quantidadeVendas)} icone={Receipt}/></div>
      </div>
      <DashboardSalesChart key={resultado!.intervalo.inicio+resultado!.intervalo.fim} intervalo={resultado!.intervalo} serie={dados.serieVendas}/>
      <section className="dx-strip">{[
        ['A receber · atual',moeda(dados.saldoReceber)],['Vencidos · atual',moeda(dados.recebiveisVencidos)],
        ['Recebido no período',moeda(dados.recebidoPeriodo)],['Fornecedores · atual',moeda(dados.contasFornecedores)],
        ['Compras no período',moeda(dados.comprasPeriodo)],['Sem estoque · atual',dados.estoque.zerados],['Clientes · atual',dados.clientesCadastrados],
      ].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</section>
      <div className="dx-full"><DashboardExpensesChart formas={dados.formasPagamento}/></div>
      <div className="dx-half"><DashboardInventoryPanel estoque={dados.estoque}/></div>
      <div className="dx-half"><DashboardReceivablesPanel dados={dados}/></div>
      <section className="dx-card dx-full"><h2>Contas de fornecedores</h2><p>Saldo em aberto · posição atual</p><strong>{moeda(dados.contasFornecedores)}</strong><p><a href="/fornecedores?visao=contas">Consultar fornecedores →</a></p></section>
      <div className="dx-half"><DashboardRecentActivity itens={dados.movimentacoes}/></div>
      <div className="dx-half"><DashboardAlerts dados={dados}/></div>
    </div>}
  </div>
}
