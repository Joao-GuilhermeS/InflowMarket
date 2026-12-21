// oxlint-disable-next-line no-unused-expressions
async page => {
  const chaves = []
  let primeiraStatus = 0
  const interceptar = async route => {
    chaves.push(route.request().postDataJSON().p_chave)
    if (chaves.length === 1) {
      const resposta = await route.fetch()
      primeiraStatus = resposta.status()
      if (!resposta.ok()) throw new Error('Servidor não aceitou a primeira tentativa')
      await route.abort('failed')
    } else await route.continue()
  }
  await page.route('**/rest/v1/rpc/registrar_venda_offline', interceptar)
  try {
    await page.getByPlaceholder('Digite o nome do produto...').fill('Tomate Cenários')
    await page.locator('.product-result').click()
    await page.getByLabel('Preço unitário de Tomate Cenários', { exact: true }).fill('2')
    await page.getByRole('button', { name: 'Finalizar venda', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Nova venda' }).click()
    await page.getByText(/0 pendente\(s\)/).waitFor({ timeout: 60000 })
    if (chaves.length < 2 || new Set(chaves).size !== 1) throw new Error('Repetição idempotente não observada')
    return { primeiraStatus, tentativas: chaves.length, mesmaChave: true }
  } finally { await page.unroute('**/rest/v1/rpc/registrar_venda_offline', interceptar) }
}
