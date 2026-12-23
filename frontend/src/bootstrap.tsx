import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './context/AuthContext'
import { SyncCoordinator } from './offline/SyncCoordinator'
import { AtualizacaoAplicativo } from './offline/AtualizacaoAplicativo'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <SyncCoordinator />
        <App />
        <AtualizacaoAplicativo />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
