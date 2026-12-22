// Somente para a instância descartável InflowMarketHomologacao.
import { createClient } from '@supabase/supabase-js'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const url = process.env.SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const anonKey = process.env.SUPABASE_ANON_KEY
if (url !== 'http://127.0.0.1:55321' || !serviceKey || !anonKey) {
  throw new Error('Configure as credenciais da instância local isolada na porta 55321.')
}
const options = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(url, serviceKey, options)
const statePath = join(tmpdir(), 'inflow-homologacao-pdv-state.json')
const password = 'Homologacao-local-2026!'
const sql = text => execFileSync('docker', [
  'exec', '-i', 'supabase_db_InflowMarketHomologacao', 'psql', '-U', 'postgres', '-d', 'postgres',
  '-v', 'ON_ERROR_STOP=1', '-At',
], { input: text, encoding: 'utf8' }).trim()
const uuid = value => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Error('UUID inválido')
  return value
}

if (process.argv[2] === 'preparar') {
  if (existsSync(statePath)) throw new Error('Estado de homologação já existe. Preserve ou descarte a instância anterior antes de repetir.')
  const state = { tenant: randomUUID(), cliente: randomUUID(), produto: randomUUID(), produtoRpc: randomUUID(), caixas: [] }
  writeFileSync(statePath, JSON.stringify(state))
  for (let i = 1; i <= 2; i++) {
    const email = `offline-caixa${i}@inflow.invalid`
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
    if (error || !data.user) throw new Error(error?.message ?? 'Falha ao criar usuário local.')
    state.caixas.push({ auth: uuid(data.user.id), usuario: randomUUID(), email })
    writeFileSync(statePath, JSON.stringify(state))
  }
  const [a, b] = state.caixas
  sql(`begin;
    insert into public.tenant(id,nome) values('${state.tenant}','Hortifruti Homologação');
    insert into public.usuario(id,auth_user_id,tenant_id,nome,email,perfil) values
      ('${a.usuario}','${a.auth}','${state.tenant}','Caixa 1','${a.email}','VENDEDOR'),
      ('${b.usuario}','${b.auth}','${state.tenant}','Caixa 2','${b.email}','VENDEDOR');
    insert into public.produto(id,tenant_id,nome,unidade,quantidade_estoque) values
      ('${state.produto}','${state.tenant}','Tomate Homologação','KG',5),
      ('${state.produtoRpc}','${state.tenant}','Produto RPC','KG',10);
    commit;`)
  state.cliente = uuid(sql(`select id from public.cliente where tenant_id='${state.tenant}' and is_balcao`))
  writeFileSync(statePath, JSON.stringify(state))
  console.log('Fixtures locais preparadas para dois caixas.')
} else if (process.argv[2] === 'verificar') {
  const state = JSON.parse(readFileSync(statePath, 'utf8'))
  const caixa = state.caixas[0]
  const client = createClient(url, anonKey, options)
  const { error: loginError } = await client.auth.signInWithPassword({ email: caixa.email, password })
  if (loginError) throw loginError
  if (!state.rpc) {
    state.rpc = { chave: randomUUID(), terminal: randomUUID(), ocorrida: new Date().toISOString() }
    writeFileSync(statePath, JSON.stringify(state))
  }
  const args = {
    p_tenant_id: state.tenant, p_cliente_id: state.cliente, p_vendedor_id: caixa.usuario,
    p_tipo: 'AVISTA', p_forma: 'DINHEIRO', p_prazo: null,
    p_itens: [{ produto_id: state.produtoRpc, quantidade: 2, preco: 5 }],
    p_chave: state.rpc.chave, p_terminal_id: state.rpc.terminal, p_ocorrida_em: state.rpc.ocorrida,
    p_operador_id: caixa.usuario,
  }
  const results = await Promise.all([
    client.rpc('registrar_venda_offline', args), client.rpc('registrar_venda_offline', args),
  ])
  if (results.some(r => r.error) || results[0].data !== results[1].data) {
    console.error(results.map(r => ({ status: r.status, error: r.error?.message, code: r.error?.code })))
    throw new Error('Falha na idempotência concorrente via PostgREST.')
  }
  const tenant = uuid(state.tenant)
  const result = JSON.parse(sql(`select json_build_object(
    'vendas',(select count(*) from public.venda where tenant_id='${tenant}'),
    'origens',(select count(*) from inflow_private.venda_origem where tenant_id='${tenant}'),
    'saidas',(select count(*) from public.movimentacao_estoque where tenant_id='${tenant}' and tipo='VENDA'),
    'tomate',(select quantidade_estoque from public.produto where id='${uuid(state.produto)}'),
    'rpc',(select quantidade_estoque from public.produto where id='${uuid(state.produtoRpc)}')
  )::text;`))
  console.log(result)
  if (result.vendas !== 3 || result.origens !== 3 || result.saidas !== 3 ||
      Number(result.tomate) !== -3 || Number(result.rpc) !== 8) {
    throw new Error('Os resultados dos dois caixas e da repetição concorrente não conferem.')
  }
} else {
  throw new Error('Use preparar ou verificar.')
}
