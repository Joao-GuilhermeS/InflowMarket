import {
  useEffect,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { AuthContext, type Usuario } from './auth-context'
import { supabase } from '../lib/supabase'
import { supabaseConfig } from '../lib/supabase-config'
import { lerGrant, limparGrant, salvarGrant } from '../offline/session'

interface AuthProviderProps {
  children: ReactNode
}

async function servidorIndisponivel(): Promise<boolean> {
  const { url, key } = supabaseConfig(import.meta.env)
  try {
    const response = await fetch(`${url}/auth/v1/health`, {
      headers: { apikey: key }, signal: AbortSignal.timeout(5000), cache: 'no-store',
    })
    return response.status >= 500
  } catch {
    return true
  }
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [usuario, setUsuario] = useState<Usuario | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [acessoOffline, setAcessoOffline] = useState(false)

  useEffect(() => {
    let ativo = true
    let geracao = 0
    let recebeuEvento = false
    let sessaoAtual: Session | null = null
    let perfilValidadoId: string | null = null
    let offline = false
    const timers = new Set<number>()
    function restaurarOffline(): boolean {
      const grant = lerGrant()
      if (!grant) return false
      perfilValidadoId = grant.usuario.auth_user_id
      offline = true
      setAcessoOffline(true)
      setUsuario(grant.usuario)
      setCarregando(false)
      return true
    }
    async function aplicarSessao(nova: Session | null, carregar = true, saiu = false) {
      const requisicao = ++geracao
      sessaoAtual = nova
      setSession(nova)
      setUser(nova?.user ?? null)
      if (!nova?.user) {
        if (!saiu && lerGrant() && (!navigator.onLine || await servidorIndisponivel())) {
          if (ativo && requisicao === geracao && restaurarOffline()) return
        }
        if (!ativo || requisicao !== geracao) return
        limparGrant(); perfilValidadoId = null; offline = false; setAcessoOffline(false)
        setUsuario(null); setCarregando(false); return
      }
      const grant = lerGrant()
      if (grant && grant.usuario.auth_user_id !== nova.user.id) limparGrant()
      const manterPerfilDuranteFalha = () => !carregar && navigator.onLine &&
        perfilValidadoId === nova.user.id && lerGrant()?.usuario.auth_user_id === nova.user.id
      if (!navigator.onLine && grant?.usuario.auth_user_id === nova.user.id && restaurarOffline()) return
      if (carregar) setCarregando(true)
      try {
        const { data, error, status } = await supabase.from('usuario')
          .select('id, auth_user_id, tenant_id, nome, email, perfil, ativo')
          .eq('auth_user_id', nova.user.id).abortSignal(AbortSignal.timeout(8000)).single()
        if (!ativo || requisicao !== geracao) return
        if (error && (status === 0 || status >= 500 || error.code === '57014')) {
          if (manterPerfilDuranteFalha()) return
          if (lerGrant()?.usuario.auth_user_id === nova.user.id && restaurarOffline()) return
        }
        offline = false; setAcessoOffline(false)
        if (!error && data?.ativo) {
          perfilValidadoId = nova.user.id
          try { salvarGrant(data) } catch (error) {
            console.error('Não foi possível preparar o acesso offline.', error)
          }
          setUsuario(data)
        } else {
          limparGrant(); perfilValidadoId = null; setUsuario(null)
          if (error) console.error('Erro ao buscar usuário:', error.message)
        }
      } catch {
        if (ativo && requisicao === geracao) {
          if (manterPerfilDuranteFalha()) return
          if (lerGrant()?.usuario.auth_user_id === nova.user.id && await servidorIndisponivel()) {
            if (ativo && requisicao === geracao && restaurarOffline()) return
          }
          if (ativo && requisicao === geracao) { perfilValidadoId = null; setUsuario(null); setAcessoOffline(false) }
        }
      } finally {
        if (ativo && requisicao === geracao) setCarregando(false)
      }
    }
    if (!navigator.onLine) restaurarOffline()
    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (ativo && !recebeuEvento) void aplicarSessao(session)
    }).catch(() => { if (ativo && !recebeuEvento) setCarregando(false) })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      recebeuEvento = true
      // Do not await Supabase requests inside its Auth callback/lock.
      const timer = window.setTimeout(() => {
        timers.delete(timer)
        if (ativo) {
          // Supabase pode emitir SIGNED_IN ao recuperar o foco da aba.
          // A mesma identidade já validada pode continuar visível durante a consulta.
          const carregarInicial = !session || sessaoAtual?.user.id !== session.user.id
          void aplicarSessao(session, carregarInicial, event === 'SIGNED_OUT')
        }
      }, 0)
      timers.add(timer)
    })
    const atualizarPerfil = () => {
      if (offline && !lerGrant()) {
        offline = false; setAcessoOffline(false); setUsuario(null)
      }
      if (sessaoAtual) void aplicarSessao(sessaoAtual, false)
      else if (offline && navigator.onLine) {
        void supabase.auth.getSession().then(async ({ data: { session } }) => {
          if (!ativo) return
          if (session) void aplicarSessao(session, false)
          else if (!(await servidorIndisponivel()) && ativo) {
            limparGrant(); offline = false; setAcessoOffline(false); setUsuario(null)
          }
        })
      }
    }
    window.addEventListener('focus', atualizarPerfil)
    window.addEventListener('online', atualizarPerfil)
    window.addEventListener('offline', atualizarPerfil)
    const interval = window.setInterval(atualizarPerfil, 60000)
    return () => {
      ativo = false; geracao++; subscription.unsubscribe()
      window.removeEventListener('focus', atualizarPerfil)
      window.removeEventListener('online', atualizarPerfil)
      window.removeEventListener('offline', atualizarPerfil)
      window.clearInterval(interval)
      timers.forEach(timer => window.clearTimeout(timer))
    }
  }, [])

  async function sair() {
    limparGrant()
    setAcessoOffline(false); setUsuario(null); setUser(null); setSession(null)
    const { error } = await supabase.auth.signOut()

    if (error) {
      console.error('Erro ao sair:', error.message)
    }
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        usuario,
        carregando,
        acessoOffline,
        sair,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

