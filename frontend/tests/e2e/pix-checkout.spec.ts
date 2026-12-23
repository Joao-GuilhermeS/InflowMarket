import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/src/context/AuthContext.tsx*', route => route.fulfill({
    contentType: 'application/javascript',
    body: "import React from '/node_modules/.vite/deps/react.js'; import { AuthContext } from '/src/context/auth-context.ts'; export function AuthProvider({children}) { return React.createElement(AuthContext.Provider,{value:{user:{id:'u1'},usuario:{id:'u1',auth_user_id:'u1',tenant_id:'t1',nome:'Gerente',perfil:'GERENTE'},carregando:false,acessoOffline:false,sair:async()=>{}}},children) }",
  }))
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
  }
  const tenant = {
    id: 't1', nome: 'Loja Teste', logo: null, logo_url: null, documento: null,
    telefone: null, endereco: null, politica_estoque: 'PERMITIR',
  }
  await page.route('**/rest/v1/**', async route => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    const url = new URL(request.url())
    let data: unknown = []
    if (url.pathname.endsWith('/cliente')) {
      data = [{
        id: 'c1', tenant_id: 't1', nome: 'Cliente Teste', is_balcao: false, ativo: true,
        cpf_cnpj: null, telefone: null, email: null, endereco: null, data_criacao: '2026-01-01',
      }]
    } else if (url.pathname.endsWith('/produto')) {
      data = [{
        id: 'p1', tenant_id: 't1', nome: 'Café', descricao: null, unidade: 'UN',
        quantidade_estoque: 20, ativo: true, data_criacao: '2026-01-01',
      }]
    } else if (url.pathname.endsWith('/usuario')) {
      data = [{ id: 'u1', nome: 'Gerente' }]
    } else if (url.pathname.endsWith('/tenant_pix_conta')) {
      data = [
        { id: 'pix-1', tenant_id: 't1', nome: 'Conta Principal', pix_key: 'principal@loja.test', pix_receiver_name: 'Loja Teste', pix_city: 'Sao Paulo', ativo: true, criada_em: '2026-01-01' },
        { id: 'pix-2', tenant_id: 't1', nome: 'Conta Secundária', pix_key: '+5511999999999', pix_receiver_name: 'Loja Teste', pix_city: 'Sao Paulo', ativo: true, criada_em: '2026-02-01' },
      ]
    } else if (url.pathname.endsWith('/tenant')) {
      data = request.headers()['accept']?.includes('vnd.pgrst.object') ? tenant : [tenant]
    }
    return route.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(data) })
  })
  await page.goto('/pdv')
  await expect(page.getByRole('heading', { name: 'Nova venda' })).toBeVisible({ timeout: 15000 })
})

test('Pix lista contas do tenant e gera QR com o total atualizado', async ({ page }) => {
  await page.getByLabel('Vendedor').selectOption('u1')
  await page.getByRole('textbox', { name: 'Cliente' }).fill('Cliente Teste')
  await page.getByRole('button', { name: /Cliente Teste/ }).click()
  await page.getByPlaceholder('Digite o nome do produto...').fill('Café')
  await page.getByRole('button', { name: /Café/ }).click()
  await page.getByLabel('Preço unitário de Café').fill('42.50')
  await page.getByRole('button', { name: 'Pix', exact: true }).click()

  const conta = page.getByLabel('Conta Pix para receber')
  await expect(conta).toBeVisible()
  await expect(conta.locator('option')).toHaveCount(3)
  await conta.selectOption('pix-2')
  await expect(page.locator('.pix-checkout-qr > svg')).toBeVisible()
  await expect(page.locator('.pix-checkout-qr')).toContainText('Conta Secundária')
  await expect(page.locator('.pix-checkout-qr')).toContainText('42,50')

  await page.getByLabel('Preço unitário de Café').fill('50')
  await expect(page.locator('.pix-checkout-qr')).toContainText('50,00')
})
