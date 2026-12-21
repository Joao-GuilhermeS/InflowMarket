// oxlint-disable-next-line no-unused-expressions
async page => {
  await page.route('**/rest/v1/rpc/registrar_venda_offline', route => route.abort('failed'))
  await page.context().setOffline(true)
  await page.goto('http://127.0.0.1:4176/pdv')
  await page.getByText(/1 pendente\(s\)/).waitFor({ timeout: 30000 })
  const novaVersao = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys()).find(x => x.includes('precache')))
    const key = (await cache.keys()).find(x => x.url.includes('index.html'))
    return !!key && (await (await cache.match(key)).text()).includes('inflow-simulation-update')
  })
  if (!novaVersao) throw new Error('Nova versão não carregada')
  await page.getByText(/1 pendente\(s\)/).waitFor()
  await page.context().setOffline(false)
  await page.unroute('**/rest/v1/rpc/registrar_venda_offline')
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.getByText(/0 pendente\(s\)/).waitFor({ timeout: 60000 })
  return { novaVersaoOffline: true, pendentePreservada: true, sincronizada: true }
}
