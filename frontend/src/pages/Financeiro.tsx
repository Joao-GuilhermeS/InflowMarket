import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Search, Wallet, ArrowUpRight, RefreshCw } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { podeGerenciarAdministracao } from '../auth/permissions'
import { carregarFinanceiro, baixarComprovante } from '../services/FinanceiroService'
import type { Financeiro as DadosFinanceiros, VendaFinanceira } from '../features/financeiro/model'
import { dataCurta, dia, extrato, moeda, normalizar, prazo, somar } from '../features/financeiro/model'
import { ResumoCards, StatusPrazo, Vazio } from '../features/financeiro/shared'
import { ClientDetail } from '../features/financeiro/ClientDetail'
import { PaymentDialog } from '../features/financeiro/PaymentDialog'
import { TransactionList } from '../features/financeiro/TransactionList'
import '../features/financeiro/financeiro.css'

export default function Financeiro() {
  const { usuario } = useAuth()
  return <FinanceiroLoja key={usuario?.tenant_id ?? 'global'} />
}
function FinanceiroLoja() {
  const { usuario } = useAuth()
  const tenantId = usuario?.tenant_id
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const clienteId = params.get('cliente')
  const [dados, setDados] = useState<DadosFinanceiros | null>(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [versao, setVersao] = useState(0)
  const [busca, setBusca] = useState('')
  const [visao, setVisao] = useState('abertos')
  const [status, setStatus] = useState(params.get('status') === 'atraso' ? 'atraso' : 'todos')
  const [inicio, setInicio] = useState('')
  const [fim, setFim] = useState('')
  const [pagina, setPagina] = useState(1)
  const [pagamento, setPagamento] = useState<{ clienteId: string; nome: string; venda: VendaFinanceira | null; saldo: number } | null>(null)
  useEffect(() => {
    if (!tenantId) return
    let ativo = true
    carregarFinanceiro(tenantId).then(d => { if (ativo) setDados(d) }).catch(e => { if (ativo) setErro(e instanceof Error ? e.message : 'Falha ao carregar o financeiro.') }).finally(() => { if (ativo) setCarregando(false) })
    return () => { ativo = false }
  }, [tenantId, versao])
  function atualizar() { setCarregando(true); setErro(''); setDados(null); setVersao(v => v + 1) }
  async function comprovante(id: string) { try { await baixarComprovante(id); setAviso('') } catch(e) { setAviso((e as Error).message) } }
  if (!tenantId) return <div className="financeiro"><h1>Contas a receber</h1><Vazio texto="Selecione uma loja para consultar o financeiro." /></div>
  if (carregando) return <div className="financeiro" role="status"><h1>Contas a receber</h1><p className="fin-empty">Carregando contas e histórico financeiro…</p></div>
  if (erro || !dados) return <div className="financeiro"><h1>Contas a receber</h1><p className="fin-error" role="alert">{erro || 'Dados indisponíveis.'}</p><button onClick={atualizar}>Tentar novamente</button></div>
  const hoje = dia()
  const vendas = dados.vendas.filter(v => v.status !== 'CANCELADA')
  const abertas = vendas.filter(v => v.saldo > 0)
  const cliente = dados.clientes.find(c => c.id === clienteId)
  const clientes = dados.clientes.map(c => {
    const pedidos = vendas.filter(v => v.cliente_id === c.id)
    return { ...c, pedidos, saldo: somar(pedidos.map(v => v.saldo)), pago: somar(dados.pagamentos.filter(p => p.cliente_id === c.id && p.status === 'REGISTRADO').map(p => Number(p.valor))), ultima: pedidos.map(v => v.data_venda).sort().at(-1) ?? null }
  }).filter(c => {
    const consulta = normalizar(busca.trim())
    const buscaNumerica = consulta.replace(/\D/g, '')
    const bate = !consulta || normalizar(c.nome).includes(consulta) || (buscaNumerica.length > 0 && [c.cpf_cnpj, c.telefone].some(v => v?.replace(/\D/g, '').includes(buscaNumerica))) || c.pedidos.some(v => String(v.numero).includes(consulta.replace(/^#/, '')))
    const p = prazo(c.pedidos).tipo
    return bate && (visao !== 'abertos' || c.saldo > 0) && (status === 'todos' || (status === 'dia' ? ['dia', 'breve'].includes(p) : p === status))
  }).sort((a, b) => b.saldo - a.saldo || a.nome.localeCompare(b.nome))
  const totalPaginas = Math.max(1, Math.ceil(clientes.length / 10))
  const paginaAtual = Math.min(pagina, totalPaginas)
  const clientesPagina = clientes.slice((paginaAtual - 1) * 10, paginaAtual * 10)
  const podeReceber = podeGerenciarAdministracao(usuario?.perfil ?? null)
  function abrirPagamento(venda: VendaFinanceira | null) {
    if (!cliente) return
    setPagamento({ clienteId: cliente.id, nome: cliente.nome, venda, saldo: venda?.saldo ?? somar(abertas.filter(v => v.cliente_id === cliente.id).map(v => v.saldo)) })
  }
  const periodoValido = !inicio || !fim || inicio <= fim
  const historico = clientes.flatMap(c => extrato(dados, c.id).filter(e => !!e.pagamentoId).map(e => ({ ...e, descricao: `${c.nome} • ${e.descricao}` }))).filter(e => periodoValido && (!inicio || dia(new Date(e.data)) >= inicio) && (!fim || dia(new Date(e.data)) <= fim)).sort((a, b) => a.data.localeCompare(b.data))
  return <div className="financeiro">
    {aviso && <p className="fin-notice" role="status">{aviso}<button className="fin-text-button" onClick={() => setAviso('')}>Dispensar</button></p>}
    {clienteId ? cliente ? <ClientDetail cliente={cliente} dados={dados} podeReceber={podeReceber} onPagamento={abrirPagamento} onComprovante={comprovante} /> : <><Link to="/financeiro">Voltar ao financeiro</Link><Vazio texto="Cliente não encontrado nesta loja." /></> : <>
      <header className="fin-heading"><div><span className="fin-eyebrow"><Wallet size={15} /> GESTÃO FINANCEIRA</span><h1>Contas a receber</h1><p>Acompanhe seus recebimentos, prazos e o histórico de cada cliente.</p></div><button onClick={atualizar}><RefreshCw size={16} /> Atualizar</button></header>
      <ResumoCards cards={[
        { titulo: 'Total a receber', valor: somar(abertas.map(v => v.saldo)), detalhe: 'Saldo pendente de todos os clientes' },
        { titulo: 'Clientes devedores', valor: new Set(abertas.map(v => v.cliente_id)).size, quantidade: true, detalhe: 'Com compras em aberto' },
        { titulo: 'Em atraso', valor: somar(abertas.filter(v => v.data_vencimento && v.data_vencimento < hoje).map(v => v.saldo)), detalhe: 'Saldo de compras vencidas' },
        { titulo: 'Recebido no mês', valor: somar(dados.pagamentos.filter(p => p.status === 'REGISTRADO' && dia(new Date(p.data)).slice(0, 7) === hoje.slice(0, 7) && dia(new Date(p.data)) <= hoje).map(p => Number(p.valor))), detalhe: 'Inclui vendas à vista e baixas' },
      ]} />
      <section className="fin-panel"><div className="fin-filters"><label className="fin-search">Buscar cliente ou pedido<div><Search size={18} /><input type="search" value={busca} placeholder="Nome, CPF/CNPJ, telefone ou pedido" onChange={e => { setBusca(e.target.value); setPagina(1) }} /></div></label><label>Visualização<select aria-label="Visualização" value={visao} onChange={e => { setVisao(e.target.value); setPagina(1) }}><option value="abertos">Clientes em aberto</option><option value="todos">Todos os clientes</option><option value="historico">Histórico geral de pagamentos</option></select></label><label>Status do prazo<select aria-label="Status do prazo" value={status} onChange={e => { setStatus(e.target.value); setPagina(1) }}><option value="todos">Todos os prazos</option><option value="dia">Em dia</option><option value="hoje">Vencendo hoje</option><option value="atraso">Vencidos</option><option value="quitado">Sem pendências</option></select></label></div>
      {visao === 'historico' ? <><div className="fin-filters"><label>Data inicial<input type="date" value={inicio} max={fim || undefined} onChange={e => setInicio(e.target.value)} /></label><label>Data final<input type="date" min={inicio || undefined} value={fim} onChange={e => setFim(e.target.value)} /></label></div>{!periodoValido && <p className="fin-error" role="alert">Revise o intervalo de datas.</p>}<TransactionList eventos={historico} onComprovante={comprovante} /></> : <>
        <div className="fin-panel-title"><h2>Carteira de clientes</h2><span>{clientes.length} cliente{clientes.length === 1 ? '' : 's'}</span></div>
        {!clientes.length ? <Vazio /> : <><div className="fin-table-wrap"><table><thead><tr><th>Cliente</th><th>Contato</th><th>Última compra</th><th>Status do prazo</th><th>Saldo devedor</th><th>Histórico pago</th><th>Ações</th></tr></thead><tbody>{clientesPagina.map(c => <tr key={c.id} className="fin-client-row" onClick={event => {
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          if ((event.target as Element).closest('a,button,input,select,textarea') || window.getSelection()?.toString()) return
          navigate(`?cliente=${c.id}`)
        }}><td><Link className="fin-client-link" to={`?cliente=${c.id}`}>{c.nome}</Link><small>{c.cpf_cnpj || 'Sem documento'}</small></td><td>{c.telefone || '—'}</td><td>{dataCurta(c.ultima)}</td><td><StatusPrazo vendas={c.pedidos} /></td><td><strong>{moeda(c.saldo)}</strong></td><td>{moeda(c.pago)}</td><td><Link className="fin-client-link" to={`?cliente=${c.id}`} aria-label={`Ver extrato de ${c.nome}`}>Ver extrato <ArrowUpRight size={14} /></Link></td></tr>)}</tbody></table></div>
        <div className="fin-mobile-cards">{clientesPagina.map(c => <Link key={c.id} className="fin-client-card" to={`?cliente=${c.id}`} aria-label={`Ver extrato de ${c.nome}`}><span className="fin-client-card-heading"><span>{c.nome}<small>{c.telefone || 'Sem telefone'}</small></span><strong>{moeda(c.saldo)}</strong></span><StatusPrazo vendas={c.pedidos} /><span>Última compra: {dataCurta(c.ultima)}</span><span>Histórico pago: {moeda(c.pago)}</span><span className="fin-client-link">Ver extrato <ArrowUpRight size={16} /></span></Link>)}</div></>}
        <nav className="fin-pagination" aria-label="Paginação de clientes"><span>Página {paginaAtual} de {totalPaginas}</span><button disabled={paginaAtual <= 1} onClick={() => setPagina(paginaAtual - 1)}>Anterior</button><button disabled={paginaAtual >= totalPaginas} onClick={() => setPagina(paginaAtual + 1)}>Próxima</button></nav>
      </>}
      </section>
    </>}
    {pagamento && <PaymentDialog clienteId={pagamento.clienteId} nome={pagamento.nome} vendaId={pagamento.venda?.id ?? null} vendas={dados.vendas} onClose={() => setPagamento(null)} onSaved={() => { setPagamento(null); setAviso('Pagamento registrado. Saldos e histórico atualizados.'); atualizar() }} />}
  </div>
}

