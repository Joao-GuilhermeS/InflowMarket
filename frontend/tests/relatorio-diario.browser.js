// Executar com playwright-cli run-code após remover "export default ".
// Servidor local em 3183 e API simulada.
export default async (page) => {
  await page.unrouteAll()
  page.setDefaultTimeout(10000)
  const itens = [
    { id: 'i1', produto_id: 'p1', quantidade: 2, preco_unitario: 10, valor_total: 20, produto: { nome: 'Tomate', unidade: 'kg' } },
    { id: 'i2', produto_id: 'p2', quantidade: 1, preco_unitario: 5, valor_total: 5, produto: { nome: 'Cebola', unidade: 'kg' } },
  ]
  const vendas = [
    { id: 'v1', numero: 1, data_venda: '2026-10-01T12:00:00-03:00', valor_total: 25, cliente: { nome: 'Zé' }, tenant: { nome: 'Loja' }, item_venda: itens },
    { id: 'v2', numero: 2, data_venda: '2026-10-01T13:00:00-03:00', valor_total: 20, cliente: { nome: 'Ana' }, tenant: { nome: 'Loja' }, item_venda: [itens[0]] },
    { id: 'v3', numero: 3, data_venda: '2026-10-02T12:00:00-03:00', valor_total: 5, cliente: { nome: 'Bia' }, tenant: { nome: 'Loja' }, item_venda: [itens[1]] },
  ]
  await page.route('**/src/context/AuthContext.tsx*', route => route.fulfill({
    contentType: 'application/javascript',
    body: "import React from '/node_modules/.vite/deps/react.js'; import { AuthContext } from '/src/context/auth-context.ts'; export function AuthProvider({children}) { return React.createElement(AuthContext.Provider,{value:{user:{id:'u1'},usuario:{id:'u1',tenant_id:'t1',nome:'Gerente',perfil:'GERENTE'},carregando:false,acessoOffline:false,sair:async()=>{}}},children) }",
  }))
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,OPTIONS' }
  await page.route('**/rest/v1/**', async route => {
    const req = route.request(), url = new URL(req.url()), tabela = url.pathname.split('/').at(-1)
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    let data = []
    if (tabela === 'venda') {
      if (url.searchParams.get('select')?.includes('cliente(nome)')) {
        const filtros = url.searchParams.getAll('data_venda')
        const de = filtros.find(f => f.startsWith('gte.'))?.slice(4)
        const ate = filtros.find(f => f.startsWith('lt.'))?.slice(3)
        data = vendas.filter(v => Date.parse(v.data_venda) >= Date.parse(de) && Date.parse(v.data_venda) < Date.parse(ate))
      } else data = { ...vendas[0], tenant_id: 't1', cliente_id: 'c1', vendedor_id: 'u1', tipo_venda: 'AVISTA',
        forma_pagamento: 'PIX', valor_pago: 25, saldo: 0, status: 'PAGA' }
    } else if (tabela === 'tenant') data = { nome: 'Loja' }
    else if (tabela === 'cliente') data = { nome: 'Zé' }
    else if (tabela === 'usuario') data = { nome: 'Gerente' }
    else if (tabela === 'romaneio') data = { numero: 123 }
    else if (tabela === 'item_venda') data = itens
    else if (tabela === 'produto') data = itens.map(i => ({ id: i.produto_id, ...i.produto }))
    return route.fulfill({ contentType: 'application/json', headers, body: JSON.stringify(data) })
  })
  await page.goto('http://127.0.0.1:3183/relatorio-diario')
  await page.getByLabel('Data inicial').fill('2026-10-01')
  await page.getByLabel('Data final').fill('2026-10-02')
  await page.getByRole('button', { name: 'Gerar relatório' }).click()
  await page.getByRole('link', { name: 'Abrir pedido 2 de Ana' }).waitFor()
  const primeira = page.getByRole('table').last()
  if (!(await primeira.innerText()).includes('Ana') || (await primeira.getByRole('link').allTextContents()).join(',') !== '#2,#1')
    throw Error('Ordenação alfabética divergente')
  await page.getByRole('link', { name: 'Abrir pedido 1 de Zé' }).click()
  await page.getByRole('heading', { name: /Romaneio/ }).waitFor()
  await page.getByRole('link', { name: 'Voltar ao relatório' }).click()
  await page.getByRole('link', { name: 'Abrir pedido 1 de Zé' }).waitFor()
  if (await page.getByLabel('Data inicial').inputValue() !== '2026-10-01') throw Error('Período perdido')
  return 'Relatório e navegação validados'
}
