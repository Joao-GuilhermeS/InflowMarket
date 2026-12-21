export default async (page) => {
  await page.unrouteAll({ behavior: 'wait' })
  let politica = 'PERMITIR'
  let cancelada = false
  const venda = { id:'v1', tenant_id:'t1', cliente_id:'c1', vendedor_id:'u1', numero:1,
    data_venda:'2026-10-01T12:00:00Z', tipo_venda:'PRAZO', prazo_dias:7,
    valor_total:100, valor_pago:0, saldo:100, status:'EM_ABERTO' }
  await page.route('**/src/context/AuthContext.tsx*', r => r.fulfill({
    contentType:'application/javascript',
    body:`export const useAuth=()=>({user:{id:'a1'},usuario:{id:'u1',tenant_id:'t1',nome:'Gerente',perfil:'GERENTE'},carregando:false,sair:async()=>{}});export const AuthProvider=({children})=>children;`,
  }))
  await page.route('**/rest/v1/**', async r => {
    const t = new URL(r.request().url()).pathname.split('/').at(-1)
    let data = []
    if (t === 'configurar_politica_estoque') {
      politica = r.request().postDataJSON().p_politica
      data = null
    } else if (t === 'cancelar_venda') {
      if (r.request().postDataJSON().p_motivo !== 'Pedido duplicado') throw Error('Motivo incorreto')
      cancelada = true
      data = 'v1'
    } else if (t === 'tenant') data = { id:'t1', nome:'Loja', politica_estoque:politica }
    else if (t === 'venda') data = { ...venda, ...(cancelada ? { status:'CANCELADA', saldo:0 } : {}) }
    else if (t === 'cliente') data = { nome:'Cliente' }
    else if (t === 'usuario') data = { nome:'Gerente' }
    else if (t === 'romaneio') data = { numero:1 }
    else if (t === 'item_venda') data = [{ id:'i1', produto_id:'p1', quantidade:1, preco_unitario:100, valor_total:100 }]
    else if (t === 'produto' && new URL(r.request().url()).searchParams.has('id')) data = [{ id:'p1', nome:'Tomate', unidade:'KG' }]
    return r.fulfill({ contentType:'application/json', body:JSON.stringify(data) })
  })
  await page.goto('http://127.0.0.1:3183/produtos')
  await page.getByLabel('Vendas com estoque insuficiente').selectOption('BLOQUEAR')
  await page.getByText('Política de estoque atualizada.').waitFor()
  await page.goto('http://127.0.0.1:3183/vendas/v1/romaneio')
  await page.getByRole('button', { name:'Cancelar venda', exact:true }).click()
  await page.getByLabel('Motivo', { exact:true }).fill('Pedido duplicado')
  await page.getByRole('button', { name:'Confirmar cancelamento' }).click()
  await page.getByText('Venda cancelada.', { exact:true }).waitFor()
  if (!cancelada || politica !== 'BLOQUEAR') throw Error('Alterações não registradas')
  return 'Política e cancelamento validados com API simulada.'
}
