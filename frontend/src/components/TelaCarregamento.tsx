import { useEffect, useState } from 'react'

export function TelaCarregamento() {
  const [demorou, setDemorou] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setDemorou(true), 12000)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <div className="loading-screen" role="status">
      {demorou ? <>
        <span>O acesso está demorando para carregar.</span>
        <span>Confira a conexão e tente novamente. Seus dados locais serão preservados.</span>
        <button type="button" onClick={() => window.location.reload()}>Tentar novamente</button>
      </> : <>
        <span className="loading-spinner" aria-hidden="true" />
        <span>Carregando sua sessão...</span>
      </>}
    </div>
  )
}
