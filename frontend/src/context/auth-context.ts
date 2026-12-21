import { createContext } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import type { UsuarioOffline } from '../offline/session'

export type Usuario = UsuarioOffline

export interface AuthContextData {
  session: Session | null
  user: User | null
  usuario: Usuario | null
  carregando: boolean
  acessoOffline: boolean
  sair: () => Promise<void>
}

export const AuthContext = createContext<AuthContextData | undefined>(undefined)

