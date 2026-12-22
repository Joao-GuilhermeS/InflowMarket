// Executar com playwright-cli run-code --filename tests/offline-pdv.browser.js
// Requer o preview de produção em http://127.0.0.1:4175.
// A expressão é carregada diretamente pelo comando run-code.
// oxlint-disable-next-line no-unused-expressions
async page => {
  const authId = '11111111-1111-4111-8111-111111111111'
  const tenant = '22222222-2222-4222-8222-222222222222'
  const operador = '33333333-3333-4333-8333-333333333333'
  const cliente = '44444444-4444-4444-8444-444444444444'
  const produto = '55555555-5555-4555-8555-555555555555'
  const user = { id: authId, aud: 'authenticated', role: 'authenticated', email: 'teste@example.com',
    app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() }
  const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url')
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: authId, role: 'authenticated', exp })}.signature`
  const profile = { id: operador, auth_user_id: authId, tenant_id: tenant, nome: 'Ana',
    email: user.email, perfil: 'VENDEDOR', ativo: true }
  const loja = { id: tenant, nome: 'Hortifruti', logo: null, documento: null, telefone: null,
    endereco: null, politica_estoque: 'PERMITIR' }
  let disconnected = false
  const attempts = []
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
    'access-control-allow-methods': '*' }
  const fulfill = (route, data) => route.fulfill({ status: 200, contentType: 'application/json',
    headers, body: JSON.stringify(data) })
  await page.route('**/auth/v1/**', async route => {
    if (disconnected) return route.abort()
    if (route.request().method() === 'OPTIONS') return fulfill(route, {})
    return fulfill(route, { access_token: token, refresh_token: 'test-refresh', token_type: 'bearer',
      expires_in: 3600, expires_at: exp, user })
  })
  await page.route('**/rest/v1/**', async route => {
    if (disconnected) return route.abort()
    if (route.request().method() === 'OPTIONS') return fulfill(route, {})
    const url = new URL(route.request().url())
    const table = url.pathname.split('/').at(-1)
    if (table === 'registrar_venda_offline') {
      attempts.push(route.request().postDataJSON())
      // Simula a perda da primeira resposta depois de registrar a venda.
      if (attempts.length === 1) return route.abort()
      return fulfill(route, '66666666-6666-4666-8666-666666666666')
    }
    if (table === 'usuario') return fulfill(route, url.searchParams.has('auth_user_id') ? profile : [{ id: operador, nome: 'Ana' }])
    if (table === 'tenant') return fulfill(route, loja)
    if (table === 'cliente') return fulfill(route, [{ id: cliente, tenant_id: tenant, nome: 'Balcão',
      is_balcao: true, ativo: true }])
    if (table === 'produto') return fulfill(route, [{ id: produto, tenant_id: tenant, nome: 'Tomate',
      unidade: 'KG', quantidade_estoque: 2, ativo: true }])
    if (table === 'romaneio') return fulfill(route, [])
    return fulfill(route, [])
  })
  await page.goto('http://127.0.0.1:4175/login')
  await page.getByLabel('E-mail').fill(user.email)
  await page.getByLabel('Senha', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: 'Entrar no Sistema' }).click()
  await page.getByPlaceholder('Digite o nome do produto...').waitFor()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.getByPlaceholder('Digite o nome do produto...').waitFor()
  disconnected = true
  await page.context().setOffline(true)
  await page.reload()
  await page.getByPlaceholder('Digite o nome do produto...').fill('Tomate')
  await page.locator('.product-result').click()
  await page.getByLabel('Preço unitário de Tomate').fill('5')
  await page.waitForFunction(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('inflowmarket-offline')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      const drafts = await new Promise((resolve, reject) => {
        const request = db.transaction('drafts').objectStore('drafts').getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      return drafts.some(d => d.itens.some(i => i.preco_unitario === 5))
    } finally { db.close() }
  })
  await page.reload()
  await page.getByLabel('Preço unitário de Tomate').waitFor()
  if (Number(await page.getByLabel('Preço unitário de Tomate').inputValue()) !== 5) {
    throw new Error('O carrinho não foi recuperado.')
  }
  await page.getByRole('button', { name: 'Finalizar venda', exact: true }).click()
  await page.getByText('Venda salva no dispositivo').waitFor()
  await page.reload()
  await page.getByText(/1 pendente\(s\)/).waitFor()
  disconnected = false
  await page.context().setOffline(false)
  await page.waitForFunction(() => true)
  for (let i = 0; i < 40 && attempts.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 1000))
  if (attempts.length < 2 || attempts[0].p_chave !== attempts[1].p_chave ||
      attempts[0].p_operador_id !== operador || attempts[0].p_tenant_id !== tenant) {
    throw new Error('A venda não foi reenviada com a mesma chave e operador.')
  }
  await page.getByText(/0 pendente\(s\)/).waitFor({ timeout: 15000 })
  return 'Fluxo offline, recarga e repetição idempotente validados com Supabase simulado.'
}
