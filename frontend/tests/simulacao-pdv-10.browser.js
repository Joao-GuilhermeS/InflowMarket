// oxlint-disable-next-line no-unused-expressions
async page => {
  let statusServidor
  const adulterar = async route => {
    const payload = route.request().postDataJSON()
    payload.p_itens[0].produto_id = '00000000-0000-4000-8000-000000000001'
    const resposta = await route.fetch({ postData: JSON.stringify(payload) })
    statusServidor = resposta.status()
    await route.fulfill({ response: resposta })
  }
  await page.route('**/rest/v1/rpc/registrar_venda_offline', adulterar)
  await page.getByPlaceholder('Digite o nome do produto...').fill('Tomate Cenários')
  await page.locator('.product-result').click()
  await page.getByLabel('Preço unitário de Tomate Cenários', { exact: true }).fill('2')
  await page.getByRole('button', { name: 'Finalizar venda', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Nova venda' }).click()
  await page.getByText(/1 em revisão/).waitFor({ timeout: 60000 })
  if (statusServidor < 400) throw new Error('Servidor aceitou produto inválido')
  await page.unroute('**/rest/v1/rpc/registrar_venda_offline', adulterar)
  await page.locator('.offline-queue summary').click()
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await page.getByText(/0 pendente\(s\)/).waitFor({ timeout: 60000 })
  await page.locator('.offline-queue summary').click()
  return { statusServidor, revisaoExibida: true, novaTentativaSincronizada: true }
}
