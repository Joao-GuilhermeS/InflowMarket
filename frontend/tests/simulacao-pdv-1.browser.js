// oxlint-disable-next-line no-unused-expressions
async page => {
  await page.goto('http://127.0.0.1:4176/login')
  await page.getByLabel('E-mail').fill('sim-caixa1@inflow.invalid')
  await page.getByLabel('Senha', { exact: true }).fill('Simulacao-local-2026!')
  await page.getByRole('button', { name: 'Entrar no Sistema' }).click()
  await page.getByPlaceholder('Digite o nome do produto...').waitFor({ timeout: 30000 })
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const adicionar = async quantidade => {
    await page.getByPlaceholder('Digite o nome do produto...').fill('Tomate Cenários')
    await page.locator('.product-result').click()
    await page.getByLabel('Preço unitário de Tomate Cenários', { exact: true }).fill('2')
    await page.getByLabel('Quantidade de Tomate Cenários', { exact: true }).fill(String(quantidade))
  }
  await adicionar(1)
  await page.getByRole('button', { name: 'Finalizar venda', exact: true }).click()
  await page.getByText('Venda sincronizada').waitFor({ timeout: 30000 })
  await page.getByRole('dialog').getByRole('button', { name: 'Nova venda' }).click()
  await page.getByText(/0 pendente\(s\)/).waitFor({ timeout: 30000 })
  await page.context().setOffline(true)
  await adicionar(3)
  await page.waitForFunction(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('inflowmarket-offline')
      req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error)
    })
    try {
      const rows = await new Promise((resolve, reject) => {
        const req = db.transaction('drafts').objectStore('drafts').getAll()
        req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error)
      })
      return rows.some(r => r.itens.some(i => i.quantidade === 3 && i.preco_unitario === 2))
    } finally { db.close() }
  })
  return 'Venda online confirmada e carrinho offline persistido antes de fechar o navegador.'
}
