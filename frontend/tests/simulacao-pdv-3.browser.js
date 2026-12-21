// oxlint-disable-next-line no-unused-expressions
async page => {
  const inicio = Date.now()
  await page.context().setOffline(false)
  await page.getByText(/0 pendente\(s\)/).waitFor({ timeout: 180000 })
  return { sincronizacaoMs: Date.now() - inicio, pendentes: 0 }
}
