// Executar com playwright-cli run-code após remover "export default ".
// Requer o servidor Vite local em 3183. Toda a API é simulada.
export default async (page) => {
  await page.unrouteAll()
  page.setDefaultTimeout(10000)
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' }
  const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  const conta = { entrada_id: 'e1', tenant_id: 't1', fornecedor_id: 'f1', fornecedor_nome: 'Batata',
    data: hoje + 'T12:00:00Z', observacao: null, valor_total: 92000, valor_pago: 55100, saldo: 36900 }
  const pagamentos = [8800, 1200, 6900, 6600, 8000, 10000, 13600].map((valor, i) => ({
    id: 'p' + i, entrada_id: 'e1', data: hoje, tipo: i === 0 ? 'FRETE' : 'PIX', valor, estornado_em: null,
  }))
  await page.route('**/src/context/AuthContext.tsx*', route => route.fulfill({
    contentType: 'application/javascript',
    body: "import React from '/node_modules/.vite/deps/react.js'; import { AuthContext } from '/src/context/auth-context.ts'; export function AuthProvider({children}) { return React.createElement(AuthContext.Provider,{value:{user:{id:'u1'},usuario:{id:'u1',tenant_id:'t1',nome:'Gerente',perfil:'GERENTE'},carregando:false,acessoOffline:false,sair:async()=>{}}},children) }",
  }))
  await page.route('**/rest/v1/**', async route => {
    const req = route.request(), tabela = new URL(req.url()).pathname.split('/').at(-1)
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    let data = []
    if (tabela === 'fornecedor') data = [{ id: 'f1', nome: 'Batata', ativo: true }]
    if (tabela === 'consultar_contas_fornecedores') data = { contas: [conta], total: 1, pagina: 1, totais: conta }
    if (tabela === 'contas_fornecedores') data = conta
    if (tabela === 'item_entrada') data = [{ id: 'i1', quantidade: 800, custo_unitario: 115, valor_total: 92000, produto: { nome: 'Batata especial', unidade: 'kg' } }]
    if (tabela === 'pagamento_fornecedor') data = pagamentos
    if (tabela === 'registrar_pagamento_fornecedor') {
      const body = req.postDataJSON()
      pagamentos.push({ id: 'novo', entrada_id: 'e1', data: body.p_data, tipo: body.p_tipo, valor: body.p_valor })
      conta.valor_pago += body.p_valor; conta.saldo -= body.p_valor; data = 'novo'
    }
    if (tabela === 'estornar_pagamento_fornecedor') {
      const p = pagamentos.find(x => x.id === req.postDataJSON().p_pagamento)
      p.estornado_em = hoje; p.motivo_estorno = req.postDataJSON().p_motivo
      conta.valor_pago -= p.valor; conta.saldo += p.valor
    }
    return route.fulfill({ contentType: 'application/json', headers, body: JSON.stringify(data) })
  })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('http://127.0.0.1:3183/fornecedores?visao=debitos&fornecedor=f1&entrada=e1')
  await page.getByRole('dialog').waitFor()
  await page.getByRole('button', { name: 'Registrar pagamento' }).click()
  await page.getByLabel('Valor (R$)').fill('100')
  await page.getByRole('button', { name: 'Confirmar lançamento' }).click()
  await page.getByText('Lançamento registrado.', { exact: true }).first().waitFor()
  await page.waitForFunction(() => document.querySelector('dialog')?.textContent.includes('Lançamento registrado.'))
  if (conta.saldo !== 36800) throw Error('Saldo após pagamento divergente')
  await page.getByRole('button', { name: 'Estornar', exact: true }).last().click()
  await page.getByLabel('Motivo do estorno').fill('Correção do lançamento')
  await page.getByRole('button', { name: 'Confirmar estorno' }).click()
  await page.waitForFunction(() => document.querySelector('dialog')?.textContent.includes('Lançamento estornado.'))
  if (conta.saldo !== 36900) throw Error('Saldo após estorno divergente')
  await page.getByRole('button', { name: 'Fechar detalhes' }).click()
  await page.setViewportSize({ width: 375, height: 812 })
  await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth)
  return 'Pagamento, estorno e layout mobile validados'
}
