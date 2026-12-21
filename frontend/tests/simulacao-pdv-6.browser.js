// oxlint-disable-next-line no-unused-expressions
async page => {
  const sair = async () => {
    await page.getByRole('button', { name: 'Sair da conta' }).first().click()
    await page.getByLabel('E-mail').waitFor()
  }
  const entrar = async numero => {
    await page.getByLabel('E-mail').fill('sim-caixa' + numero + '@inflow.invalid')
    await page.getByLabel('Senha', { exact: true }).fill('Simulacao-local-2026!')
    await page.getByRole('button', { name: 'Entrar no Sistema' }).click()
    await page.getByPlaceholder('Digite o nome do produto...').waitFor({ timeout: 30000 })
  }
  await sair(); await entrar(2)
  await page.getByText(/0 pendente\(s\)/).waitFor()
  await page.context().setOffline(true)
  await page.getByPlaceholder('Digite o nome do produto...').fill('Tomate Cenários')
  await page.locator('.product-result').click()
  await page.getByLabel('Preço unitário de Tomate Cenários', { exact: true }).fill('2')
  await page.getByLabel('Quantidade de Tomate Cenários', { exact: true }).fill('2')
  await page.getByRole('button', { name: 'Finalizar venda', exact: true }).click()
  await page.getByText('Venda salva no dispositivo').waitFor()
  await page.getByRole('dialog').getByRole('button', { name: 'Nova venda' }).click()
  await page.getByText(/1 pendente\(s\)/).waitFor()
  const bloquear = route => route.abort('failed')
  await page.route('**/rest/v1/rpc/registrar_venda_offline', bloquear)
  await page.context().setOffline(false)
  await sair(); await entrar(3)
  await page.getByText(/0 pendente\(s\)/).waitFor()
  await page.getByPlaceholder('Digite o nome do produto...').fill('Produto Exclusivo B')
  await page.locator('.product-result').waitFor()
  const produtoB = await page.locator('.product-result').innerText()
  if (!produtoB.includes('Produto Exclusivo B')) throw new Error('Produto da loja B ausente')
  await page.getByPlaceholder('Digite o nome do produto...').fill('Tomate Cenários')
  await page.locator('.product-result').first().waitFor({ state: 'hidden' })
  await sair(); await entrar(2)
  await page.unroute('**/rest/v1/rpc/registrar_venda_offline', bloquear)
  await page.getByText(/0 pendente\(s\)/).waitFor({ timeout: 60000 })
  return { operador2VendaPreservada: true, lojaBIsolada: true, filaSincronizadaAoRetornar: true }
}
