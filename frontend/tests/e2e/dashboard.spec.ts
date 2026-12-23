import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.beforeEach(async ({ page }) => {
  const correcoes: Record<string, unknown>[] = []
  await page.clock.setFixedTime(new Date('2026-12-22T15:00:00Z'))
  await page.route('**/src/context/AuthContext.tsx*', route => route.fulfill({
    contentType: 'application/javascript',
    body: "import React from '/node_modules/.vite/deps/react.js'; import { AuthContext } from '/src/context/auth-context.ts'; export function AuthProvider({children}) { return React.createElement(AuthContext.Provider,{value:{user:{id:'u1'},usuario:{id:'u1',auth_user_id:'u1',tenant_id:'t1',nome:'Gerente',perfil:'GERENTE'},carregando:false,acessoOffline:false,sair:async()=>{}}},children) }",
  }))
  const headers = { 'access-control-allow-origin':'*', 'access-control-allow-headers':'*', 'access-control-allow-methods':'GET,POST,OPTIONS' }
  await page.route('**/rest/v1/**', async route => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status:204, headers })
    if (request.url().includes('dashboard_executivo')) {
      const { p_inicio } = request.postDataJSON()
      const serie = p_inicio === '2026-12-22' ? [{dia:'2026-12-22',total:120}] :
        p_inicio === '2026-12-21' ? [{dia:'2026-12-21',total:80},{dia:'2026-12-22',total:120}] :
        [{dia:'2026-12-02',total:50},{dia:'2026-12-14',total:80},{dia:'2026-12-22',total:120}]
      return route.fulfill({contentType:'application/json',headers,body:JSON.stringify({
        faturamento:250,faturamentoAnterior:100,quantidadeVendas:3,quantidadeVendasAnterior:1,
        recebidoPeriodo:80,saldoReceber:60,recebiveisVencidos:20,venceHoje:0,proximos7:0,devedores:1,
        contasFornecedores:30,comprasPeriodo:45,clientesCadastrados:4,clientesAtivos:3,
        estoque:{ativos:5,zerados:1},serieVendas:serie,formasPagamento:[],movimentacoes:[],atualizadoEm:'2026-12-22T15:00:00Z',
      })})
    }
    if (request.url().includes('dashboard_financeiro_periodo')) {
      const { p_inicio } = request.postDataJSON()
      const serieFinanceira = p_inicio === '2026-12-22'
        ? [{dia:'2026-12-22',vendas:120,entradas:45,lucro:75}]
        : p_inicio === '2026-12-21'
          ? [{dia:'2026-12-21',vendas:80,entradas:0,lucro:80},{dia:'2026-12-22',vendas:120,entradas:45,lucro:75}]
          : [{dia:'2026-12-02',vendas:50,entradas:10,lucro:40},{dia:'2026-12-14',vendas:80,entradas:20,lucro:60},{dia:'2026-12-22',vendas:120,entradas:45,lucro:75}]
      return route.fulfill({contentType:'application/json',headers,body:JSON.stringify({
        serieFinanceira,formasPagamento:[{forma:'PIX',total:80}],recebidoPeriodo:80,
        recebimentos:[{id:'p1',data:'2026-12-22T15:00:00Z',valor:80,forma:'PIX',pixDestino:'pix@loja.test',observacao:'',clienteId:'c1',cliente:'Cliente Teste',vendaReferenciaId:null,vendaReferencia:null,aplicacoes:[]}],
      })})
    }
    if (request.url().includes('listar_movimentacoes')) {
      return route.fulfill({contentType:'application/json',headers,body:JSON.stringify({
        itens:[{id:'p1',tipo:'recebimento',data:'2026-12-22T15:00:00Z',nome:'Cliente Teste',valor:50,status:'REGISTRADO',tenant_id:'t1'}],
        total:1,
      })})
    }
    if (request.url().includes('corrigir_pagamento_cliente')) {
      const input = request.postDataJSON()
      correcoes.push({
        id:'audit1',criado_em:'2026-12-22T16:00:00Z',entidade:'recebimento',entidade_id:input.p_pagamento,
        usuario_id:'u1',motivo:input.p_motivo,
        valor_anterior:{valor:50,forma:'PIX'},valor_novo:{valor:input.p_valor,forma:input.p_forma},
      })
      return route.fulfill({contentType:'application/json',headers,body:JSON.stringify({id:'p1'})})
    }
    if (request.url().includes('/rest/v1/pagamento?')) {
      const payment = {id:'p1',tenant_id:'t1',cliente_id:'c1',valor:50,forma_pagamento:'PIX',data:'2026-12-22T15:00:00Z',observacao:'',status:'REGISTRADO',pix_destino:'pix@loja.test',venda_referencia_id:'v1'}
      return route.fulfill({contentType:'application/json',headers,body:JSON.stringify(
        request.headers()['accept']?.includes('vnd.pgrst.object') ? payment : [payment]
      )})
    }
    if (request.url().includes('/rest/v1/cliente?')) {
      const cliente = {nome:'Cliente Teste',cpf_cnpj:'12345678900',telefone:'11999990000'}
      return route.fulfill({contentType:'application/json',headers,body:JSON.stringify(
        request.headers()['accept']?.includes('vnd.pgrst.object') ? cliente : [cliente]
      )})
    }
    if (request.url().includes('/rest/v1/pagamento_aplicacao?')) {
      const url = new URL(request.url())
      const rows = url.searchParams.get('pagamento_id') === 'eq.p1'
        ? [{id:'a1',venda_id:'v1',valor_aplicado:50}]
        : []
      return route.fulfill({contentType:'application/json',headers,body:JSON.stringify(rows)})
    }
    if (request.url().includes('/rest/v1/venda?')) {
      const url = new URL(request.url())
      const rows = url.searchParams.get('select')?.includes('saldo')
        ? [{saldo:50}]
        : [{id:'v1',numero:101}]
      return route.fulfill({contentType:'application/json',headers,body:JSON.stringify(rows)})
    }
    if (request.url().includes('/rest/v1/tenant_pix_conta?')) {
      return route.fulfill({contentType:'application/json',headers,body:JSON.stringify([{nome:'Conta principal',pix_key:'pix@loja.test'}])})
    }
    if (request.url().includes('/rest/v1/movimentacao_correcao?')) {
      return route.fulfill({contentType:'application/json',headers,body:JSON.stringify(correcoes)})
    }
    if (request.url().includes('/rest/v1/historico?')) {
      return route.fulfill({contentType:'application/json',headers,body:'[]'})
    }
    const loja = {id:'t1',nome:'Loja'}
    return route.fulfill({contentType:'application/json',headers,body:JSON.stringify(
      request.headers()['accept']?.includes('vnd.pgrst.object') ? loja : [loja]
    )})
  })
  await page.goto('/dashboard')
  await expect(page.getByRole('region', {name:'Faturamento'})).toBeVisible({timeout:15000})
})

test('colunas mantêm tamanho limitado em hoje, semana e mês esparso', async ({ page }) => {
  for (const [nome, quantidade] of [['Hoje',1],['Esta semana',2],['Este mês',3]] as const) {
    await page.getByRole('button',{name:nome,exact:true}).click()
    const colunas = page.locator('.dx-canvas-hit')
    await expect(colunas).toHaveCount(quantidade)
    const area = await page.locator('.dx-canvas-wrap').boundingBox()
    const primeira = await colunas.first().boundingBox()
    const ultima = await colunas.last().boundingBox()
    expect(primeira!.width).toBeLessThanOrEqual(44)
    expect(primeira!.x).toBeGreaterThan(area!.x)
    expect(ultima!.x + ultima!.width).toBeLessThanOrEqual(area!.x + area!.width)
    await colunas.first().click()
    await expect(colunas.first()).toHaveAttribute('aria-pressed','true')
    await expect(page.getByText('Média móvel',{exact:true})).toHaveCount(0)
  }
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  if (page.viewportSize()!.width < 500) {
    await page.setViewportSize({width:360,height:800})
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const card = await page.getByRole('region',{name:'Faturamento'}).boundingBox()
    expect(card!.x + card!.width).toBeLessThanOrEqual(360)
  }
})

test('overview alinha cards no desktop, empilha em telas menores e destaca o hover', async ({ page }) => {
  const aside = page.locator('.dx-overview-side')
  const chart = page.locator('.dx-chart-card')
  await expect(chart).toBeVisible()
  await page.locator('.dx-canvas-hit').first().hover()
  await expect(page.locator('.dx-chart-tooltip')).toBeVisible()
  await expect(page.locator('.dx-chart-tooltip')).toContainText('Margem')

  if (page.viewportSize()!.width >= 1024) {
    const sideBox = await aside.boundingBox()
    const chartBox = await chart.boundingBox()
    expect(chartBox!.x).toBeGreaterThan(sideBox!.x + sideBox!.width)
    expect(Math.abs(chartBox!.y - sideBox!.y)).toBeLessThan(2)
    expect(Math.abs((chartBox!.y + chartBox!.height) - (sideBox!.y + sideBox!.height))).toBeLessThan(2)
  }

  for (const width of [390,768]) {
    await page.setViewportSize({width,height:844})
    await expect.poll(async () => {
      const sideBox = await aside.boundingBox()
      const chartBox = await chart.boundingBox()
      return !!sideBox && !!chartBox && chartBox.y >= sideBox.y + sideBox.height && Math.abs(chartBox.x - sideBox.x) < 6
    }, { message: `Cards empilhados em ${width}px` }).toBe(true)
  }
})

test('drill-down preserva período e forma e mostra destino Pix', async ({ page }) => {
  await page.getByRole('button',{name:'Ver recebimentos por Pix'}).click()
  await expect(page).toHaveURL(/\/recebimentos\?.*inicio=2026-12-01.*forma=PIX/)
  await expect(page.getByRole('heading',{name:'Recebimentos'})).toBeVisible()
  await expect(page.getByLabel('Forma de pagamento')).toHaveValue('PIX')
  await expect(page.getByText('pix@loja.test')).toBeVisible()
  await expect(page.getByRole('link',{name:'Voltar ao Dashboard'})).toHaveAttribute('href',/dashboard\?/)
})

test('abre detalhe da movimentação e confirma correção com prévia e motivo', async ({ page }) => {
  await page.getByRole('link',{name:'Ver todas'}).click()
  await expect(page).toHaveURL(/\/movimentacoes$/)
  await expect(page.getByRole('heading',{name:'Movimentações'})).toBeVisible()
  await page.getByRole('link').filter({hasText:'Cliente Teste'}).click()
  await expect(page).toHaveURL(/\/movimentacoes\/recebimento\/p1$/)
  await expect(page.getByRole('heading',{name:'Recebimento',level:1})).toBeVisible()
  await expect(page.getByText('pix@loja.test')).toBeVisible()
  await page.getByRole('button',{name:'Corrigir lançamento'}).click()
  await page.getByLabel('Valor (R$)').fill('65')
  await expect(page.getByText(/Variação no lançamento: \+R\$\s?15,00/)).toBeVisible()
  await expect(page.getByText(/reaplicado.*FIFO/i)).toBeVisible()
  await page.getByLabel('Motivo da correção').fill('Valor digitado incorretamente.')
  const [request] = await Promise.all([
    page.waitForRequest(request => request.url().includes('corrigir_pagamento_cliente')),
    page.getByRole('button',{name:'Confirmar correção'}).click(),
  ])
  expect(request.postDataJSON()).toMatchObject({p_pagamento:'p1',p_valor:65,p_forma:'PIX',p_pix_destino:'pix@loja.test'})
  await expect(page.getByRole('status')).toContainText('Correção registrada')
  await expect(page.getByText('CORRECAO')).toBeVisible()
})

test('permite corrigir recebimento legado à vista sem aplicação persistida', async ({ page }) => {
  const headers = { 'access-control-allow-origin':'*', 'access-control-allow-headers':'*', 'access-control-allow-methods':'GET,POST,OPTIONS' }
  await page.route('**/rest/v1/pagamento?*', route => {
    const payment = {
      id:'p1',tenant_id:'t1',cliente_id:'c1',valor:50,forma_pagamento:'DINHEIRO',
      data:'2026-12-22T15:00:00Z',observacao:'Pagamento referente à venda 101',
      status:'REGISTRADO',pix_destino:null,venda_referencia_id:null,
    }
    return route.fulfill({
      contentType:'application/json',headers,
      body:JSON.stringify(route.request().headers()['accept']?.includes('vnd.pgrst.object') ? payment : [payment]),
    })
  })
  await page.route('**/rest/v1/pagamento_aplicacao?*', route => route.fulfill({
    contentType:'application/json',headers,body:'[]',
  }))
  await page.route('**/rest/v1/venda?*', route => {
    const url = new URL(route.request().url())
    const rows = url.searchParams.get('select')?.includes('saldo')
      ? [{id:'v1',numero:101,saldo:0,valor_total:50,valor_pago:50,status:'PAGA',tipo_venda:'AVISTA'}]
      : [{id:'v1',numero:101}]
    return route.fulfill({contentType:'application/json',headers,body:JSON.stringify(rows)})
  })

  await page.getByRole('link',{name:'Ver todas'}).click()
  await page.getByRole('link').filter({hasText:'Cliente Teste'}).click()
  await expect(page.getByText('Venda #101')).toBeVisible()
  await page.getByRole('button',{name:'Corrigir lançamento'}).click()
  await expect(page.getByText(/Saldo disponível para esta correção: R\$\s?50,00/)).toBeVisible()
  await page.getByLabel('Valor (R$)').fill('40')
  await page.getByLabel('Motivo da correção').fill('Corrigindo o valor do recebimento legado.')
  await page.getByRole('button',{name:'Confirmar correção'}).click()
  await expect(page.getByRole('status')).toContainText('Correção registrada')
})

test('abre e corrige pagamento a fornecedor com prévia e motivo', async ({ page }) => {
  const headers = { 'access-control-allow-origin':'*', 'access-control-allow-headers':'*', 'access-control-allow-methods':'GET,POST,OPTIONS' }
  const responder = (body: unknown) => ({ contentType:'application/json', headers, body:JSON.stringify(body) })
  const pagamento = {
    id:'pf1', entrada_id:'e1', valor:40, tipo:'DINHEIRO', data:'2026-12-21',
    observacao:'', estornado_em:null, motivo_estorno:null,
  }
  await page.route('**/rest/v1/pagamento_fornecedor?*', route => route.fulfill(responder(
    route.request().headers()['accept']?.includes('vnd.pgrst.object') ? pagamento : [],
  )))
  await page.route('**/rest/v1/entrada_mercadoria?*', route => route.fulfill(responder({
    id:'e1', fornecedor_id:'f1', valor_total:100, data:'2026-12-20T15:00:00Z',
  })))
  await page.route('**/rest/v1/fornecedor?*', route => route.fulfill(responder({nome:'Fornecedor Teste'})))
  await page.route('**/rest/v1/rpc/corrigir_pagamento_fornecedor', route => route.fulfill(responder({id:'pf1'})))
  await page.goto('/movimentacoes/pagamento-fornecedor/pf1')
  await expect(page.getByRole('heading',{name:'Pagamento a fornecedor',level:1})).toBeVisible()
  await expect(page.getByText('Fornecedor Teste',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Corrigir lançamento'}).click()
  await page.getByLabel('Valor (R$)').fill('30')
  await expect(page.getByText(/validado contra o saldo da entrada/)).toBeVisible()
  await page.getByLabel('Motivo da correção').fill('Valor digitado incorretamente')
  const [request] = await Promise.all([
    page.waitForRequest(r => r.url().includes('corrigir_pagamento_fornecedor')),
    page.getByRole('button',{name:'Confirmar correção'}).click(),
  ])
  expect(request.postDataJSON()).toMatchObject({p_pagamento:'pf1',p_valor:30,p_tipo:'DINHEIRO'})
  await expect(page.getByRole('status')).toContainText('Correção registrada')
})

test('exporta relatório CSV com período ativo', async ({ page }) => {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button',{name:'Exportar Relatório'}).click(),
  ])
  expect(download.suggestedFilename()).toBe('dashboard-executivo-2026-12-01-2026-12-22.csv')
  const path = await download.path()
  expect(path).not.toBeNull()
  const csv = await readFile(path!, 'utf8')
  expect(csv).toContain('Total de vendas (bruto)')
  expect(csv).toContain('Evolução financeira')
  expect(csv).toContain('Cliente Teste')
  expect(csv).toContain('pix@loja.test')
})

test('separa indicadores, abre fallback e consulta cache offline', async ({ page, context }, testInfo) => {
  await expect(page.getByRole('heading',{name:'Posição atual'})).toBeVisible()
  if (testInfo.project.name === 'mobile') await page.getByText('Ver mais indicadores').click()
  await expect(page.getByRole('heading',{name:'Movimento do período'})).toBeVisible()
  await expect(page.getByText('Compras no período',{exact:true}).filter({visible:true})).toBeVisible()
  await expect(page.getByText('Recebido no período',{exact:false})).toHaveCount(1)
  await page.getByRole('button',{name:'Ver 2D'}).click()
  await expect(page.locator('.recharts-wrapper')).toBeVisible()
  await page.getByText('Consultar tabela do gráfico').click()
  await expect(page.getByRole('table')).toBeVisible()
  await context.setOffline(true)
  await page.getByRole('button',{name:'Atualizar dados'}).click()
  await expect(page.getByText(/Dados em cache/)).toBeVisible()
})
