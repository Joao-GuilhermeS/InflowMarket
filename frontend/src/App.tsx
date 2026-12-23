import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './context/useAuth'
import Layout from './components/Layout'
import { podeAcessarRota } from './auth/permissions'

const LoginPage = lazy(() => import('./pages/Login'))
const RedefinirSenha = lazy(() => import('./pages/RedefinirSenha'))
const Clientes = lazy(() => import('./pages/Clientes'))
const Produtos = lazy(() => import('./pages/Produtos'))
const Fornecedores = lazy(() => import('./pages/Fornecedores'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Recebimentos = lazy(() => import('./pages/Recebimentos'))
const PDV = lazy(() => import('./pages/PDV'))
const Vendas = lazy(() => import('./pages/Vendas'))
const Financeiro = lazy(() => import('./pages/Financeiro'))
const Usuarios = lazy(() => import('./pages/Usuarios'))
const RomaneioView = lazy(() => import('./pages/RomaneioView'))
const RelatorioDiario = lazy(() => import('./pages/RelatorioDiario'))
const Movimentacoes = lazy(() => import('./pages/Movimentacoes'))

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
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/recebimentos" element={<Recebimentos />} />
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
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="recebimentos" element={<Recebimentos />} />
          <Route path="movimentacoes" element={<Movimentacoes />} />
          <Route path="movimentacoes/:tipo/:id" element={<Movimentacoes />} />
          <Route path="pdv" element={<PDV />} />
          <Route path="vendas" element={<Vendas />} />
          <Route path="relatorio-diario" element={<RelatorioDiario />} />
          <Route path="financeiro" element={<Financeiro />} />
          <Route path="usuarios" element={<Usuarios />} />
          <Route path="vendas/:id/romaneio" element={<RomaneioView />} />
          <Route path="clientes" element={<Clientes />} />
          <Route path="entradas" element={<Navigate to="/fornecedores?visao=historico" replace />} />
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
