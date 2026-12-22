export default async (page) => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.setViewportSize({width:390,height:844})
  await page.route('**/src/context/AuthContext.tsx*', route => route.fulfill({
    contentType:'application/javascript',
    body:"import React from '/node_modules/.vite/deps/react.js'; import { AuthContext } from '/src/context/auth-context.ts'; export function AuthProvider({children}) { return React.createElement(AuthContext.Provider,{value:{user:{id:'u1'},usuario:{id:'u1',auth_user_id:'u1',tenant_id:'t1',nome:'Gerente',perfil:'GERENTE'},carregando:false,acessoOffline:false,sair:async()=>{}}},children) }"
  }))
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'}
  await page.route('**/rest/v1/**', async route=>{
    if(route.request().method()==='OPTIONS') return route.fulfill({status:204,headers})
    const rpc=route.request().url().includes('dashboard_executivo')
    const data=rpc ? {faturamento:120,faturamentoAnterior:100,quantidadeVendas:2,quantidadeVendasAnterior:1,recebidoPeriodo:80,saldoReceber:20,recebiveisVencidos:10,venceHoje:0,proximos7:0,devedores:1,contasFornecedores:30,comprasPeriodo:0,clientesCadastrados:1,estoque:{ativos:3,zerados:1},serieVendas:[],formasPagamento:[{forma:'PIX',total:80}],movimentacoes:[],atualizadoEm:new Date().toISOString()} : [{id:'t1',nome:'Loja'}]
    return route.fulfill({contentType:'application/json',headers,body:JSON.stringify(data)})
  })
  const base=process.env.TEST_BASE_URL || 'http://127.0.0.1:3183'
  await page.goto(base+'/dashboard')
  await page.getByText('Faturamento',{exact:true}).first().waitFor()
  await page.getByRole('button',{name:'7d',exact:true}).click()
  await page.waitForURL(/periodo=7d/)
  await page.getByRole('button',{name:'Ver 2D'}).click()
  await page.getByRole('button',{name:'Ver 3D'}).click()
  await page.getByText('Consultar tabela do gráfico').click()
  await page.getByRole('columnheader',{name:'Média móvel'}).waitFor()
  await page.getByRole('button',{name:'Período',exact:true}).click()
  await page.getByLabel('Data inicial').waitFor()
  await page.getByRole('button',{name:'Fechar'}).click()
  await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth)
  await page.context().setOffline(true)
  await page.getByRole('button',{name:'Atualizar dados'}).click()
  await page.getByText(/Dados em cache/).waitFor()
  await page.context().setOffline(false)
  for(const width of [360,768,1440]) {
    await page.setViewportSize({width,height:844})
    await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth)
  }
  if(errors.length) throw Error(errors.join('\n'))
}
