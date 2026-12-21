// Fixtures exclusivas da instância local isolada InflowMarketHomologacao.
import { createClient } from '@supabase/supabase-js'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (url !== 'http://127.0.0.1:55321' || !key) throw new Error('Use somente a instância local isolada.')
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const statePath = join(tmpdir(), 'inflow-simulacao-pdv-state.json')
const sql = text => execFileSync('docker', ['exec', '-i', 'supabase_db_InflowMarketHomologacao',
  'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At'],
  { input: text, encoding: 'utf8' }).trim()
const uuid = value => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Error('UUID inválido')
  return value
}
if (process.argv[2] === 'preparar') {
  if (existsSync(statePath)) throw new Error('Estado anterior preservado. Use uma instância e estado novos.')
  const state = { loja: randomUUID(), outra: randomUUID(), produto: randomUUID(),
    produtoOutro: randomUUID(), cliente: randomUUID(), clienteOutro: randomUUID(), caixas: [] }
  const save = () => writeFileSync(statePath, JSON.stringify(state))
  save()
  for (let i = 1; i <= 3; i++) {
    const email = `sim-caixa${i}@inflow.invalid`
    const { data, error } = await admin.auth.admin.createUser({
      email, password: 'Simulacao-local-2026!', email_confirm: true,
    })
    if (error || !data.user) throw new Error(error?.message ?? 'Falha ao criar conta local.')
    state.caixas.push({ auth: uuid(data.user.id), usuario: randomUUID(), email })
    save()
  }
  const [a, b, c] = state.caixas
  sql(`begin;
    insert into public.tenant(id,nome) values('${state.loja}','Loja Cenários A'),('${state.outra}','Loja Cenários B');
    insert into public.usuario(id,auth_user_id,tenant_id,nome,email,perfil) values
      ('${a.usuario}','${a.auth}','${state.loja}','Caixa A1','${a.email}','VENDEDOR'),
      ('${b.usuario}','${b.auth}','${state.loja}','Caixa A2','${b.email}','VENDEDOR'),
      ('${c.usuario}','${c.auth}','${state.outra}','Caixa B1','${c.email}','VENDEDOR');
    insert into public.cliente(id,tenant_id,nome) values
      ('${state.cliente}','${state.loja}','Cliente Cenários'),
      ('${state.clienteOutro}','${state.outra}','Cliente Exclusivo B');
    insert into public.produto(id,tenant_id,nome,unidade,quantidade_estoque) values
      ('${state.produto}','${state.loja}','Tomate Cenários','KG',50),
      ('${state.produtoOutro}','${state.outra}','Produto Exclusivo B','KG',20);
    commit;`)
  console.log('Cenários locais preparados.')
} else if (process.argv[2] === 'testar-isolamento') {
  if (!process.env.SUPABASE_ANON_KEY) throw new Error('Chave pública local ausente.')
  const state = JSON.parse(readFileSync(statePath, 'utf8'))
  const client = createClient(url, process.env.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error: loginError } = await client.auth.signInWithPassword({
    email: state.caixas[0].email, password: 'Simulacao-local-2026!',
  })
  if (loginError) throw loginError
  const leitura = await client.from('produto').select('id').eq('tenant_id', uuid(state.outra))
  if (leitura.error || leitura.data.length !== 0) throw new Error('Leitura entre lojas não bloqueada.')
  const tentativa = await client.rpc('registrar_venda_offline', {
    p_tenant_id: uuid(state.outra), p_cliente_id: uuid(state.clienteOutro),
    p_vendedor_id: uuid(state.caixas[0].usuario), p_operador_id: uuid(state.caixas[0].usuario),
    p_tipo: 'AVISTA', p_forma: 'DINHEIRO', p_prazo: null, p_chave: randomUUID(),
    p_terminal_id: randomUUID(), p_ocorrida_em: new Date().toISOString(),
    p_itens: [{ produto_id: uuid(state.produtoOutro), quantidade: 1, preco: 2 }],
  })
  if (!tentativa.error) throw new Error('Venda entre lojas não bloqueada.')
  console.log({ leituraOutraLoja: leitura.data.length, vendaBloqueada: true, codigo: tentativa.error.code })
  await client.auth.signOut()
} else if (process.argv[2] === 'verificar') {
  const state = JSON.parse(readFileSync(statePath, 'utf8'))
  const loja = uuid(state.loja), outra = uuid(state.outra), produto = uuid(state.produto)
  const result = JSON.parse(sql(`select json_build_object(
    'vendas',(select count(*) from public.venda where tenant_id='${loja}'),
    'origens',(select count(*) from inflow_private.venda_origem where tenant_id='${loja}'),
    'saidas',(select count(*) from public.movimentacao_estoque where tenant_id='${loja}' and tipo='VENDA'),
    'quantidade',(select sum(i.quantidade) from public.item_venda i join public.venda v on v.id=i.venda_id where v.tenant_id='${loja}'),
    'valor',(select sum(valor_total) from public.venda where tenant_id='${loja}'),
    'chaves',(select count(distinct chave) from inflow_private.venda_origem where tenant_id='${loja}'),
    'operadores',(select count(distinct usuario_id) from inflow_private.venda_origem where tenant_id='${loja}'),
    'estoque',(select quantidade_estoque from public.produto where id='${produto}'),
    'prazo',(select count(*) from public.venda where tenant_id='${loja}' and tipo_venda='PRAZO'),
    'pix',(select count(*) from public.venda where tenant_id='${loja}' and forma_pagamento='PIX'),
    'cartao',(select count(*) from public.venda where tenant_id='${loja}' and forma_pagamento='CARTAO'),
    'outra_loja',(select count(*) from public.venda where tenant_id='${outra}'),
    'saldo_cliente',(select saldo_devedor from public.conta_cliente where cliente_id='${uuid(state.cliente)}')
  )::text;`))
  console.log(result)
  if (result.vendas !== 111 || result.origens !== 111 || result.saidas !== 111 ||
      Number(result.estoque) !== -64 || result.prazo !== 1 || result.pix !== 1 ||
      result.cartao !== 1 || Number(result.quantidade) !== 114 || Number(result.valor) !== 228 ||
      result.chaves !== 111 || result.operadores !== 2 || result.outra_loja !== 0 || Number(result.saldo_cliente) !== 2) {
    throw new Error('Resultado diferente do esperado para os cenários.')
  }
} else throw new Error('Use preparar, testar-isolamento ou verificar.')
