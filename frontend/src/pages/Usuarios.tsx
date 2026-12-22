import { LojaSettings } from '../features/usuarios/LojaSettings'
import { useEffect, useState } from 'react'
import { Plus, RefreshCw, Search, ShieldCheck, Users } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { listarEquipe } from '../services/UsuarioService'
import type { UsuarioEquipe, AcaoEquipe } from '../services/UsuarioService'
import { UserDialog } from '../features/usuarios/UserDialog'
import { UserActions } from '../features/usuarios/UserActions'
import { ResumoCards } from '../features/financeiro/shared'
import '../features/financeiro/financeiro.css'
import '../features/usuarios/usuarios.css'

const iniciais = (nome: string) => nome.trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase()
const data = (valor: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date(valor))
export default function Usuarios() {
  const { usuario } = useAuth()
  return <Equipe key={usuario?.tenant_id ?? 'sem-loja'} tenantId={usuario?.tenant_id ?? null} proprioId={usuario?.id ?? ''} />
}
function Equipe({ tenantId, proprioId }: { tenantId: string | null; proprioId: string }) {
  const [equipe, setEquipe] = useState<UsuarioEquipe[]>([])
  const [busca, setBusca] = useState('')
  const [perfil, setPerfil] = useState('TODOS')
  const [pagina, setPagina] = useState(1)
  const [versao, setVersao] = useState(0)
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [toast, setToast] = useState('')
  const [dialog, setDialog] = useState<{ acao: AcaoEquipe; usuario?: UsuarioEquipe } | null>(null)
  useEffect(() => {
    if (!tenantId) return
    let active = true
    listarEquipe(tenantId).then(rows => { if (active) { setEquipe(rows); setErro('') } }).catch(e => { if (active) setErro(e.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [tenantId, versao])
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(''), 7000); return () => window.clearTimeout(timer) }, [toast])
  if (!tenantId) return <div className="financeiro"><h1>Gestão de Usuários e Acessos</h1><p>Selecione uma loja para gerenciar a equipe.</p></div>
  const filtered = equipe.filter(u => (perfil === 'TODOS' || u.perfil === perfil) && `${u.nome} ${u.email}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(busca.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()))
  const total = Math.max(1, Math.ceil(filtered.length / 10)); const atual = Math.min(pagina, total)
  const rows = filtered.slice((atual - 1) * 10, atual * 10)
  const action = (acao: AcaoEquipe, usuario: UsuarioEquipe) => setDialog({ acao, usuario })
  const identity = (u: UsuarioEquipe) => <div className="team-identity"><span className="team-avatar">{iniciais(u.nome)}</span><div><strong>{u.nome}{u.id === proprioId && <small>Você</small>}</strong><span>{u.email}</span></div></div>
  const role = (u: UsuarioEquipe) => <span className={`team-role ${u.perfil === 'GERENTE' ? 'team-role-manager' : ''}`}>{u.perfil === 'GERENTE' && <ShieldCheck size={13} />}{u.perfil}</span>
  const status = (u: UsuarioEquipe) => <span className={`team-status ${u.ativo ? 'team-status-active' : ''}`}>{u.ativo ? 'Ativo' : 'Inativo'}</span>
  return <div className="financeiro team-page">
    <header className="fin-heading"><div><span className="fin-eyebrow"><Users size={16} />SISTEMA / EQUIPE</span><h1>Gestão de Usuários e Acessos</h1><p>Gerencie a equipe autorizada e defina os níveis de acesso desta loja.</p></div><div className="fin-actions"><button disabled={loading} onClick={() => { setLoading(true); setVersao(v => v + 1) }}><RefreshCw size={16} />Atualizar</button><button className="fin-primary" onClick={() => setDialog({ acao: 'criar' })}><Plus size={17} />Novo usuário</button></div></header>
    <LojaSettings tenantId={tenantId}/>
    <ResumoCards cards={[{ titulo: 'Total de usuários', valor: equipe.length, quantidade: true, detalhe: 'Contas vinculadas à loja' }, { titulo: 'Gerentes', valor: equipe.filter(u => u.perfil === 'GERENTE').length, quantidade: true, detalhe: 'Administração da loja' }, { titulo: 'Vendedores', valor: equipe.filter(u => u.perfil === 'VENDEDOR').length, quantidade: true, detalhe: 'Operação de vendas' }]} />
    {toast && <div className="team-toast" role="status">{toast}<button aria-label="Fechar notificação" onClick={() => setToast('')}>×</button></div>}
    {erro && <p className="fin-error" role="alert">{erro}</p>}
    <section className="fin-panel"><div className="fin-filters"><label className="fin-search">Buscar usuário<div><Search size={17} /><input type="search" placeholder="Nome ou e-mail" value={busca} onChange={e => { setBusca(e.target.value); setPagina(1) }} /></div></label><label>Perfil<select aria-label="Perfil" value={perfil} onChange={e => { setPerfil(e.target.value); setPagina(1) }}><option value="TODOS">Todos</option><option value="GERENTE">Gerente</option><option value="VENDEDOR">Vendedor</option></select></label></div>
      {loading ? <p className="fin-empty" role="status">Carregando equipe…</p> : !rows.length ? <p className="fin-empty">{busca || perfil !== 'TODOS' ? 'Nenhum usuário corresponde aos filtros.' : 'Nenhum usuário cadastrado nesta loja.'}</p> : <><div className="fin-table-wrap"><table><thead><tr><th>Usuário</th><th>Perfil</th><th>Status</th><th>Data de cadastro</th><th>Ações</th></tr></thead><tbody>{rows.map(u => <tr key={u.id}><td>{identity(u)}</td><td>{role(u)}</td><td>{status(u)}</td><td>{data(u.data_criacao)}</td><td><UserActions usuario={u} proprio={u.id === proprioId} onAction={action} /></td></tr>)}</tbody></table></div>
      <div className="fin-mobile-cards">{rows.map(u => <article className="team-card" key={u.id}>{identity(u)}<div className="team-card-meta">{role(u)}{status(u)}</div><div className="team-card-footer"><small>Cadastro em {data(u.data_criacao)}</small><UserActions usuario={u} proprio={u.id === proprioId} onAction={action} /></div></article>)}</div></>}
      <nav className="fin-pagination" aria-label="Paginação de usuários"><span>{filtered.length} usuários · Página {atual} de {total}</span><button disabled={atual <= 1} onClick={() => setPagina(atual - 1)}>Anterior</button><button disabled={atual >= total} onClick={() => setPagina(atual + 1)}>Próxima</button></nav>
    </section>
    <p className="fin-footnote">A equipe é exclusiva desta loja. O próprio perfil e o último gerente ativo são protegidos. Excluir remove o acesso e preserva o histórico.</p>
    {dialog && <UserDialog tenantId={tenantId} {...dialog} onClose={() => setDialog(null)} onSaved={message => { setDialog(null); setToast(message); setLoading(true); setVersao(v => v + 1) }} />}
  </div>
}
