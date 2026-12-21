import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import Layout from './components/Layout'
import { podeAcessarRota } from './auth/permissions'

const LoginPage = lazy(() => import('./pages/Login'))
const RedefinirSenha = lazy(() => import('./pages/RedefinirSenha'))
const Clientes = lazy(() => import('./pages/Clientes'))
const Produtos = lazy(() => import('./pages/Produtos'))
const Fornecedores = lazy(() => import('./pages/Fornecedores'))
const Entradas = lazy(() => import('./pages/Entradas'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const PDV = lazy(() => import('./pages/PDV'))
const Vendas = lazy(() => import('./pages/Vendas'))
const Financeiro = lazy(() => import('./pages/Financeiro'))
const Usuarios = lazy(() => import('./pages/Usuarios'))
const RomaneioView = lazy(() => import('./pages/RomaneioView'))

function App() {
  const { user, usuario, carregando, sair, acessoOffline } = useAuth()

  if (carregando) {
    return (
      <div className="loading-screen">
        <span className="loading-spinner" aria-hidden="true" />
        <span>Carregando sua sessão...</span>
      </div>
    )
  }

  if (user && !usuario) return <main className="startup-error"><h1>Acesso indisponível</h1><p>Sua conta está inativa ou não está vinculada a uma loja. Fale com o gerente.</p><button onClick={() => void sair()}>Sair da conta</button></main>

  if (acessoOffline) return (
    <Suspense fallback={<div className="loading-screen">Carregando caixa...</div>}>
      <Routes>
        <Route element={<RotaAutorizada />}>
          <Route path="/pdv" element={<PDV />} />
          <Route path="*" element={<Navigate to="/pdv" replace />} />
        </Route>
      </Routes>
    </Suspense>
  )

  return (
    <Suspense
      fallback={
        <div className="loading-screen">
          <span className="loading-spinner" aria-hidden="true" />
          <span>Carregando tela...</span>
        </div>
      }
    >
      <Routes>
        <Route path="/redefinir-senha" element={<RedefinirSenha />} />
        <Route
          path="/login"
          element={user ? <Navigate to="/" replace /> : <LoginPage />}
        />
        <Route element={user ? <RotaAutorizada /> : <Navigate to="/login" replace />}>
          <Route index element={<Dashboard />} />
          <Route path="pdv" element={<PDV />} />
          <Route path="vendas" element={<Vendas />} />
          <Route path="financeiro" element={<Financeiro />} />
          <Route path="usuarios" element={<Usuarios />} />
          <Route path="vendas/:id/romaneio" element={<RomaneioView />} />
          <Route path="clientes" element={<Clientes />} />
          <Route path="entradas" element={<Entradas />} />
          <Route path="produtos" element={<Produtos />} />
          <Route path="fornecedores" element={<Fornecedores />} />
        </Route>
        <Route
          path="*"
          element={<Navigate to={user ? '/' : '/login'} replace />}
        />
      </Routes>
    </Suspense>
  )
}

function RotaAutorizada() {
  const { usuario } = useAuth()
  const { pathname } = useLocation()
  if (pathname === '/' && usuario?.perfil === 'VENDEDOR') return <Navigate to="/pdv" replace />
  if (!podeAcessarRota(usuario?.perfil ?? null, pathname)) return <main className="startup-error"><h1>Acesso restrito</h1><p>Seu perfil não permite acessar esta página.</p><a href="/pdv">Voltar para Nova venda</a></main>
  return <Layout />
}

export default App
