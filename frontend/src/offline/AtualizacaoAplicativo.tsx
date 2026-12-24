import { useState, useSyncExternalStore } from 'react'
import { registerSW } from 'virtual:pwa-register'

type EstadoAtualizacao = 'indisponivel' | 'aguardando' | 'pronta'

let estado: EstadoAtualizacao = 'indisponivel'
let aplicando = false
const ouvintes = new Set<() => void>()

function alterarEstado(novoEstado: EstadoAtualizacao) {
  estado = novoEstado
  ouvintes.forEach(ouvinte => ouvinte())
}

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte)
  return () => { ouvintes.delete(ouvinte) }
}

const obterEstado = () => estado

function acompanharAtualizacoes(registro: ServiceWorkerRegistration) {
  let ultimaVerificacao = 0
  const verificar = () => {
    if (!navigator.onLine || document.visibilityState !== 'visible' ||
        registro.installing || registro.waiting || Date.now() - ultimaVerificacao < 60_000) return
    ultimaVerificacao = Date.now()
    // A verificação não recarrega a página nem interrompe uma venda.
    void registro.update().catch(() => { /* Tentar novamente ao retornar ao app. */ })
  }
  document.addEventListener('visibilitychange', verificar)
  window.addEventListener('pageshow', verificar)
  window.addEventListener('online', verificar)
  window.setInterval(verificar, 15 * 60_000)
  verificar()
}

// Uma única inscrição por página, inclusive com StrictMode.
const atualizar = import.meta.env.PROD && 'serviceWorker' in navigator
  ? registerSW({
    immediate: true,
    onRegisteredSW: (_url, registro) => {
      if (registro) acompanharAtualizacoes(registro)
    },
    onNeedRefresh: () => alterarEstado('aguardando'),
    onNeedReload: () => {
      if (aplicando) window.location.reload()
      else alterarEstado('pronta')
    },
  })
  : undefined

export function AtualizacaoAplicativo() {
  const atualizacao = useSyncExternalStore(assinar, obterEstado)
  const [adiada, setAdiada] = useState(false)
  const [erro, setErro] = useState(false)

  async function aplicar() {
    setErro(false)
    if (atualizacao === 'pronta') {
      window.location.reload()
      return
    }
    if (!atualizar) return
    aplicando = true
    try {
      await atualizar()
      window.setTimeout(() => {
        if (aplicando) {
          aplicando = false
          setErro(true)
        }
      }, 10000)
    } catch {
      aplicando = false
      setErro(true)
    }
  }

  if (atualizacao === 'indisponivel' || adiada) return null

  return (
    <aside role="status" className="fixed bottom-4 right-4 z-[100] max-w-sm rounded-xl border border-border bg-background p-4 text-foreground shadow-lg">
      <p className="font-semibold">Atualização disponível</p>
      <p className="mt-1 text-sm">Finalize a venda e confira a sincronização antes de atualizar.</p>
      {erro && <p className="mt-2 text-sm text-destructive">Não foi possível concluir a atualização. Tente novamente.</p>}
      <div className="mt-3 flex gap-3">
        <button type="button" onClick={() => void aplicar()} className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">Atualizar agora</button>
        <button type="button" onClick={() => setAdiada(true)} className="rounded-md border border-border px-3 py-2 text-sm">Mais tarde</button>
      </div>
    </aside>
  )
}
