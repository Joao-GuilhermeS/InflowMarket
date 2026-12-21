export default async (page) => {
  await page.unrouteAll()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'})
  const sale={id:'v1',tenant_id:'t1',cliente_id:'c1',vendedor_id:'u1',numero:101,data_venda:'2026-10-01T12:00:00-03:00',data_vencimento:'2026-11-10',valor_total:100,valor_pago:40,saldo:60,status:'EM_ABERTO',tipo_venda:'PRAZO',forma_pagamento:null,prazo_dias:40}
  const customer={id:'c1',nome:'Ana Oliveira',cpf_cnpj:'123.456.789-00',telefone:'(85) 99999-0101',email:'ana@example.invalid',endereco:'Rua das Flores, 120 • Centro, Fortaleza / CE'}
  const user={id:'u1',nome:'João Silva'}
  const company={nome:'Inflow Market • Loja de demonstração',logo:null,documento:'00.000.000/0001-00',telefone:'(85) 3333-0101',endereco:'Av. Central, 500 • Fortaleza / CE'}
  let items=[{id:'i1',venda_id:'v1',produto_id:'prod1',quantidade:4,preco_unitario:20,valor_total:80},{id:'i2',venda_id:'v1',produto_id:'prod2',quantidade:1,preco_unitario:20,valor_total:20}]
  let products=[{id:'prod1',nome:'Camisa linho natural',unidade:'un'},{id:'prod2',nome:'Ecobag algodão',unidade:'un'}]
  const returns=[],returnItems=[]
  const payments=[{id:'p1',cliente_id:'c1',valor:40,data:'2026-10-03T12:00:00-03:00',forma_pagamento:'PIX',status:'REGISTRADO',observacao:null}]
  await page.route('**/src/context/AuthContext.tsx*',route=>route.fulfill({contentType:'application/javascript',body:`export const useAuth=()=>({user:{id:'u1'},usuario:{id:'u1',tenant_id:'t1',nome:'Gerente de teste',perfil:'GERENTE'},carregando:false,sair:async()=>{}});export const AuthProvider=({children})=>children;`}))
  await page.route('**/rest/v1/**',async route=>{
    const url=new URL(route.request().url()),table=url.pathname.split('/').at(-1)
    let data=[]
    if(table==='registrar_devolucao_venda'){
      const input=route.request().postDataJSON()
      const total=input.p_detalhes.itens.reduce((s,i)=>s+i.quantidade*items.find(x=>x.id===i.item_id).preco_unitario,0)
      const credit=Math.min(sale.saldo,total),id='d'+returns.length
      returns.push({id,venda_id:'v1',valor_total:total,valor_abatido:credit,valor_estornado:total-credit,estorno_externo:total>credit,status:'REGISTRADA',data:input.p_data})
      sale.saldo-=credit
      for(const i of input.p_detalhes.itens)returnItems.push({id:'di'+returnItems.length,item_venda_id:i.item_id,quantidade:i.quantidade,devolucao:{venda_id:'v1',status:'REGISTRADA'}})
      data=id
    }else if(table==='venda')data=url.searchParams.has('id')?sale:[sale]
    else if(table==='cliente')data=url.searchParams.has('id')?customer:[customer]
    else if(table==='usuario')data=url.searchParams.has('id')?user:[user]
    else if(table==='tenant')data=company
    else if(table==='romaneio')data={numero:892}
    else if(table==='item_venda')data=items
    else if(table==='produto')data=products
    else if(table==='item_devolucao')data=returnItems
    else if(table==='pagamento')data=payments
    else if(table==='pagamento_aplicacao')data=[{id:'a1',pagamento_id:'p1',venda_id:'v1',valor_aplicado:40}]
    else if(table==='devolucao')data=returns
    return route.fulfill({contentType:'application/json',body:JSON.stringify(data)})
  })
  await page.setViewportSize({width:1440,height:1100})
  await page.goto('http://127.0.0.1:3183/vendas/v1/romaneio')
  await page.getByRole('heading',{name:'Produtos da venda'}).waitFor()
  await page.locator('.rom-code img').waitFor()
  if(await page.getByRole('button',{name:'Registrar entrega',exact:true}).count()) throw Error('Acompanhamento disponível')
  await page.getByRole('button',{name:'Registrar devolução',exact:true}).click()
  await page.getByLabel('Quantidade de Camisa linho natural').fill('1')
  await page.getByLabel('Motivo da devolução').fill('Cliente solicitou troca do tamanho.')
  await page.getByRole('button',{name:'Confirmar devolução'}).click()
  await page.getByText('Saldo devedor atual: R$ 40,00',{exact:true}).waitFor()
  if(returns.length!==1)throw Error('Devolução não registrada')
  await page.emulateMedia({media:'print'})
  await page.pdf({path:'output/playwright/romaneio-a5.pdf',format:'A5',preferCSSPageSize:true,printBackground:true})
  await page.emulateMedia({media:'screen'})
  await page.setViewportSize({width:375,height:812})
  await page.screenshot({path:'output/playwright/romaneio-mobile.png',fullPage:true,animations:'disabled'})
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Overflow mobile do romaneio')
  await page.setViewportSize({width:1440,height:1100})
  await page.goto('http://127.0.0.1:3183/financeiro?cliente=c1')
  await page.getByRole('button',{name:'Extrato completo',exact:true}).click()
  await page.getByRole('heading',{name:'Extrato financeiro',exact:true}).waitFor()
  if(await page.locator('.statement-row').count()!==3)throw Error('Extrato incompleto')
  await page.getByLabel('Tipo de transação',{exact:true}).selectOption('pagamentos')
  if(await page.locator('.statement-row').count()!==1)throw Error('Filtro por pagamentos não funcionou')
  await page.getByLabel('Buscar no extrato',{exact:true}).fill('pix')
  if(await page.locator('.statement-row').count()!==1)throw Error('Busca do extrato não funcionou')
  await page.getByLabel('Tipo de transação',{exact:true}).selectOption('todas')
  await page.getByLabel('Buscar no extrato',{exact:true}).fill('')
  await page.getByLabel('Data inicial',{exact:true}).fill('2026-10-02')
  if(!(await page.locator('.statement-metrics article').first().innerText()).includes('100,00'))throw Error('Saldo anterior incorreto')
  await page.screenshot({path:'output/playwright/extrato-desktop.png',fullPage:true,animations:'disabled'})
  const download=page.waitForEvent('download')
  await page.getByRole('button',{name:'Planilha CSV'}).click()
  await (await download).saveAs('output/playwright/extrato.csv')
  page.context().on('page',async popup=>{await popup.addInitScript(()=>{window.print=()=>{}})})
  const popupPromise=page.waitForEvent('popup')
  await page.getByRole('button',{name:'Exportar PDF',exact:true}).click()
  const popup=await popupPromise
  await popup.waitForLoadState('domcontentloaded')
  await popup.pdf({path:'output/playwright/extrato-a5.pdf',format:'A5',preferCSSPageSize:true,printBackground:true})
  await popup.close()
  await page.setViewportSize({width:375,height:812})
  await page.locator('.statement-mobile details').first().locator('summary').click()
  await page.screenshot({path:'output/playwright/extrato-mobile.png',fullPage:true,animations:'disabled'})
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Overflow mobile do extrato')
  // A long document must retain every row across A5 page boundaries.
  items=Array.from({length:36},(_,i)=>({id:'long'+i,venda_id:'v1',produto_id:'lp'+i,quantidade:1,preco_unitario:10,valor_total:10}))
  products=items.map((i,n)=>({id:i.produto_id,nome:`Produto de conferência ${n+1} • descrição detalhada para expedição`,unidade:'un'}))
  sale.valor_total=360
  await page.goto('http://127.0.0.1:3183/vendas/v1/romaneio')
  await page.getByRole('heading',{name:'Produtos da venda'}).waitFor()
  await page.locator('.rom-code img').waitFor()
  await page.emulateMedia({media:'print'})
  await page.pdf({path:'output/playwright/romaneio-a5-longo.pdf',format:'A5',preferCSSPageSize:true,printBackground:true})
  await page.emulateMedia({media:'screen'})
  if(errors.length)throw Error(errors.join('\n'))
  return {result:'PASS: documento, devolução, saldos, CSV, mobile e PDFs A5',errors}
}
