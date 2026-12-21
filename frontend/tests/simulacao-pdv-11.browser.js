// oxlint-disable-next-line no-unused-expressions
async page => {
  const context = page.context()
  await context.setOffline(true)
  await page.getByPlaceholder('Digite o nome do produto...').fill('Tomate Cenários')
  await page.locator('.product-result').click()
  await page.getByLabel('Preço unitário de Tomate Cenários', { exact: true }).fill('2')
  await page.getByRole('button', { name: 'Finalizar venda', exact: true }).click()
  await page.getByText('Venda salva no dispositivo').waitFor()
  await page.getByRole('dialog').getByRole('button', { name: 'Nova venda' }).click()
  await page.getByText(/1 pendente\(s\)/).waitFor()
  const outra = await context.newPage()
  await outra.goto('http://127.0.0.1:4176/pdv')
  await outra.getByText(/1 pendente\(s\)/).waitFor({ timeout: 30000 })
  let chamadas = 0
  const contar = async route => { chamadas++; await route.continue() }
  await context.route('**/rest/v1/rpc/registrar_venda_offline', contar)
  await context.setOffline(false)
  await Promise.all([page, outra].map(p => p.evaluate(() => window.dispatchEvent(new Event('focus')))))
  await Promise.all([page, outra].map(p => p.getByText(/0 pendente\(s\)/).waitFor({ timeout: 60000 })))
  await context.unroute('**/rest/v1/rpc/registrar_venda_offline', contar)
  await outra.close()
  return { abas: 2, chamadasObservadas: chamadas, filaConcluida: true }
}
