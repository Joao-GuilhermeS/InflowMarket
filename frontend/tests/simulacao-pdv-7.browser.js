// oxlint-disable-next-line no-unused-expressions
async page => {
  await page.context().setOffline(true)
  await page.getByPlaceholder('Digite o nome do produto...').fill('Tomate Cenários')
  await page.locator('.product-result').click()
  await page.getByLabel('Preço unitário de Tomate Cenários', { exact: true }).fill('2')
  await page.getByRole('button', { name: 'Finalizar venda', exact: true }).click()
  await page.getByText('Venda salva no dispositivo').waitFor()
  await page.getByRole('dialog').getByRole('button', { name: 'Nova venda' }).click()
  await page.getByText(/1 pendente\(s\)/).waitFor()
  await page.route('**/rest/v1/rpc/registrar_venda_offline', route => route.abort('failed'))
  await page.context().setOffline(false)
  return 'Venda offline preservada enquanto a sincronização está bloqueada.'
}
