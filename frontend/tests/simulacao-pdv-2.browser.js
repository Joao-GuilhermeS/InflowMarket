// oxlint-disable-next-line no-unused-expressions
async page => {
  await page.context().setOffline(true)
  await page.goto('http://127.0.0.1:4176/pdv')
  const quantidade = page.getByLabel('Quantidade de Tomate Cenários', { exact: true })
  await quantidade.waitFor({ timeout: 30000 })
  if (Number(await quantidade.inputValue()) !== 3) throw new Error('Rascunho não restaurado')
  const adicionar = async (q = 1) => {
    await page.getByPlaceholder('Digite o nome do produto...').fill('Tomate Cenários')
    await page.locator('.product-result').click()
    await page.getByLabel('Preço unitário de Tomate Cenários', { exact: true }).fill('2')
    if (q !== 1) await quantidade.fill(String(q))
  }
  const finalizar = async () => {
    await page.getByRole('button', { name: 'Finalizar venda', exact: true }).click()
    await page.getByText('Venda salva no dispositivo').waitFor()
    await page.getByRole('dialog').getByRole('button', { name: 'Nova venda' }).click()
  }
  await finalizar()
  const inicio = Date.now()
  for (let i = 0; i < 100; i++) { await adicionar(); await finalizar() }
  const duracao = Date.now() - inicio
  await adicionar()
  await page.getByPlaceholder('Buscar cliente...').fill('Cliente Cenários')
  await page.getByRole('button', { name: /Cliente Cenários/ }).click()
  await page.getByRole('button', { name: /A prazo/ }).click()
  await finalizar()
  for (const forma of ['Pix', 'Cartão']) {
    await adicionar()
    await page.getByRole('button', { name: forma, exact: true }).click()
    await page.getByRole('button', { name: 'Finalizar venda', exact: true }).click()
    await page.getByText('Confirme o recebimento externo antes de registrar o pagamento.').waitFor()
    await page.getByLabel('Confirmei o recebimento no terminal ou banco').check()
    await finalizar()
  }
  await page.getByText(/104 pendente\(s\)/).waitFor()
  return { rascunhoRestaurado: true, vendasEmLote: 100, milissegundos: duracao, pendentes: 104, pagamentoExternoExigiuConfirmacao: true }
}
