// Supabase local isolado em 55321 e preview em 4176.
// oxlint-disable-next-line no-unused-expressions
async page => {
  const browser = page.context().browser()
  if (!browser) throw new Error('Abra uma sessão de navegador com suporte a contextos.')
  const second = await browser.newContext()
  const pages = [page, await second.newPage()]
  const base = 'http://127.0.0.1:4176'
  try {
    await Promise.all(pages.map(async (p, index) => {
      await p.goto(base + '/login')
      await p.getByLabel('E-mail').fill(`offline-caixa${index + 1}@inflow.invalid`)
      await p.getByLabel('Senha', { exact: true }).fill('Homologacao-local-2026!')
      await p.getByRole('button', { name: 'Entrar no Sistema' }).click()
      await p.getByPlaceholder('Digite o nome do produto...').waitFor({ timeout: 30000 })
      await p.evaluate(() => navigator.serviceWorker.ready)
      await p.reload()
      await p.waitForFunction(() => !!navigator.serviceWorker.controller)
      await p.getByPlaceholder('Digite o nome do produto...').waitFor()
    }))
    await Promise.all(pages.map(p => p.context().setOffline(true)))
    await Promise.all(pages.map(async p => {
      await p.reload()
      await p.getByPlaceholder('Digite o nome do produto...').fill('Tomate Homologação')
      await p.locator('.product-result').click()
      await p.getByLabel('Preço unitário de Tomate Homologação').fill('5')
      await p.getByLabel('Quantidade de Tomate Homologação', { exact: true }).fill('4')
      await p.getByRole('button', { name: 'Finalizar venda', exact: true }).click()
      await p.getByText('Venda salva no dispositivo').waitFor()
      await p.reload()
      await p.getByText(/1 pendente\(s\)/).waitFor()
    }))
    await Promise.all(pages.map(p => p.context().setOffline(false)))
    await Promise.all(pages.map(p => p.getByText(/0 pendente\(s\)/).waitFor({ timeout: 90000 })))
    return 'Dois caixas reais sincronizaram as vendas offline no Supabase local.'
  } finally {
    await page.context().setOffline(false)
    await second.close()
  }
}
