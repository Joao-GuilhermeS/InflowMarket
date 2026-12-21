// oxlint-disable-next-line no-unused-expressions
async page => {
  await page.goto('http://127.0.0.1:4176/login')
  await page.getByLabel('E-mail').fill('sim-caixa1@inflow.invalid')
  await page.getByLabel('Senha', { exact: true }).fill('Simulacao-local-2026!')
  await page.getByRole('button', { name: 'Entrar no Sistema' }).click()
  await page.getByPlaceholder('Digite o nome do produto...').waitFor({ timeout: 30000 })
  await page.getByPlaceholder('Digite o nome do produto...').fill('Tomate Cenários')
  await page.locator('.product-result').click()
  const quantidade = page.getByLabel('Quantidade de Tomate Cenários', { exact: true })
  await quantidade.fill('3')
  let liberar, iniciou
  const espera = new Promise(r => { liberar = r })
  const chamada = new Promise(r => { iniciou = r })
  const atrasar = async route => { iniciou(); await espera; await route.continue() }
  await page.route('**/rest/v1/usuario?*', atrasar)
  try {
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find(k => k.startsWith('sb-') && k.endsWith('-auth-token'))
      if (!key) throw new Error('Sessão local ausente')
      const channel = new BroadcastChannel(key)
      channel.postMessage({ event: 'SIGNED_IN', session: JSON.parse(localStorage.getItem(key)) })
      channel.close()
      window.dispatchEvent(new Event('focus'))
    })
    await Promise.race([chamada, new Promise((_, reject) => setTimeout(() => reject(new Error('Consulta não iniciada')), 10000))])
    await quantidade.waitFor({ timeout: 3000 })
    if (await quantidade.inputValue() !== '3') throw new Error('Carrinho alterado durante atualização')
    if (await page.getByText('Carregando sua sessão...').isVisible()) throw new Error('Tela bloqueante exibida')
  } finally {
    liberar()
    await page.unroute('**/rest/v1/usuario?*', atrasar)
  }
  await quantidade.waitFor()
  await page.route('**/rest/v1/usuario?*', route => route.fulfill({
    status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Falha temporária simulada' }),
  }))
  try {
    const resposta = page.waitForResponse(r => r.url().includes('/rest/v1/usuario?') && r.status() === 503)
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await resposta
    await quantidade.waitFor()
    if (await quantidade.inputValue() !== '3') throw new Error('Carrinho alterado após falha temporária')
  } finally {
    await page.unroute('**/rest/v1/usuario?*')
  }
  return { atualizacaoEmSegundoPlano: true, carrinhoPreservado: true, falhaTemporariaSemBloqueio: true }
}
