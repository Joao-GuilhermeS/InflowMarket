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
  const alterado = await page.evaluate(() => {
    const grantKey = 'inflowmarket-offline-grant-v1'
    const storage = localStorage.getItem(grantKey) ? localStorage : sessionStorage
    const grant = JSON.parse(storage.getItem(grantKey))
    grant.verifiedAt = Date.now() - 9 * 3600000
    grant.expiresAt = grant.verifiedAt + 8 * 3600000
    storage.setItem(grantKey, JSON.stringify(grant))
    const key = Object.keys(localStorage).find(k => k.startsWith('sb-') && k.endsWith('-auth-token'))
    if (!key) return false
    const session = JSON.parse(localStorage.getItem(key))
    session.expires_at = Math.floor(Date.now() / 1000) - 3600
    session.refresh_token = 'invalid-local-test-refresh'
    localStorage.setItem(key, JSON.stringify(session))
    return true
  })
  if (!alterado) throw new Error('Sessão local não encontrada')
  await page.reload()
  await page.getByRole('heading', { name: /Acesse sua conta|Acesso indisponível/ }).waitFor({ timeout: 30000 })
  if (await page.getByPlaceholder('Digite o nome do produto...').isVisible()) throw new Error('PDV permaneceu aberto')
  const pendentes = await page.evaluate(async () => {
    const db = await new Promise((r, j) => { const q = indexedDB.open('inflowmarket-offline'); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error) })
    try {
      const rows = await new Promise((r, j) => { const q = db.transaction('vendas').objectStore('vendas').getAll(); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error) })
      return rows.filter(x => x.status !== 'synced').length
    } finally { db.close() }
  })
  if (pendentes !== 1) throw new Error('Venda pendente não preservada: ' + pendentes)
  await page.context().setOffline(false)
  const sair = page.getByRole('button', { name: 'Sair da conta' })
  if (await sair.isVisible()) await sair.click()
  await page.getByLabel('E-mail').fill('sim-caixa1@inflow.invalid')
  await page.getByLabel('Senha', { exact: true }).fill('Simulacao-local-2026!')
  await page.getByRole('button', { name: 'Entrar no Sistema' }).click()
  await page.getByText(/0 pendente\(s\)/).waitFor({ timeout: 60000 })
  return { sessaoEAutorizacaoExpiradas: true, vendaPreservada: pendentes, sincronizadaAposLogin: true }
}
