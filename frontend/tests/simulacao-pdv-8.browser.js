// oxlint-disable-next-line no-unused-expressions
async page => {
  const estado = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready
    await reg.update()
    if (reg.waiting) return 'waiting'
    if (reg.installing) {
      const worker = reg.installing
      await new Promise((resolve, reject) => {
        const check = () => {
          if (worker.state === 'installed' || worker.state === 'activated') resolve()
          if (worker.state === 'redundant') reject(new Error('Atualização descartada'))
        }
        worker.addEventListener('statechange', check); check()
      })
    }
    return reg.waiting ? 'waiting' : reg.active?.state
  })
  if (estado !== 'waiting' && estado !== 'activated') throw new Error('Estado inesperado: ' + estado)
  return { atualizacaoInstalada: true, estado }
}
