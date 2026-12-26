import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import {
  OfflineDatabase, enfileirarVenda, listarVendasLocais, reservarVenda, concluirReserva,
  salvarRascunho, lerRascunho, tentarVendaNovamente, reservarConciliacao,
} from '../src/offline/database.ts'

let db
const scope = { tenantId: 'loja-a', userId: 'operador-a' }
function sale(id = 'venda-1', tenantId = scope.tenantId) {
  return {
    id, ...scope, tenantId, terminalId: 'terminal-1', occurredAt: '2026-12-21T12:00:00.000Z',
    payload: {
      p_chave: id, p_tenant_id: tenantId, p_cliente_id: 'cliente', p_vendedor_id: 'vendedor',
      p_tipo: 'PRAZO', p_forma: null, p_prazo: 7,
      p_itens: [{ produto_id: 'tomate', quantidade: 2, preco: 5 }],
    },
    receipt: { cliente: 'Cliente' },
  }
}
beforeEach(() => { db = new OfflineDatabase('test-' + crypto.randomUUID()) })
afterEach(async () => { await db.delete() })

test('persists an immutable sale across connections and isolates scopes', async () => {
  const input = sale()
  await enfileirarVenda(input, db)
  input.payload.p_itens[0].preco = 99
  const reopened = new OfflineDatabase(db.name)
  try {
    assert.equal((await listarVendasLocais(scope, reopened))[0].payload.p_itens[0].preco, 5)
    assert.equal((await listarVendasLocais({ ...scope, tenantId: 'outra' }, reopened)).length, 0)
    assert.equal((await listarVendasLocais({ ...scope, userId: 'outro' }, reopened)).length, 0)
  } finally { reopened.close() }
})

test('same key is idempotent and cannot change payload', async () => {
  await enfileirarVenda(sale(), db)
  await enfileirarVenda(sale(), db)
  const changed = sale()
  changed.payload.p_itens[0].preco = 9
  await assert.rejects(enfileirarVenda(changed, db), /outra operação/)
  assert.equal((await listarVendasLocais(scope, db)).length, 1)
})

test('preserves composed payment amounts in the offline queue', async () => {
  const input = sale()
  input.payload.p_tipo = 'AVISTA'
  input.payload.p_forma = 'DINHEIRO'
  input.payload.p_prazo = null
  input.payload.p_pix_conta_id = 'conta-pix'
  input.payload.p_pagamentos = [
    { forma: 'DINHEIRO', valor: 10 },
    { forma: 'PIX', valor: 7 },
  ]
  await enfileirarVenda(input, db)
  input.payload.p_pagamentos[0].valor = 17
  const persisted = (await listarVendasLocais(scope, db))[0]
  assert.deepEqual(persisted.payload.p_pagamentos, [
    { forma: 'DINHEIRO', valor: 10 },
    { forma: 'PIX', valor: 7 },
  ])
})

test('leases prevent simultaneous claims and recover after expiry', async () => {
  await enfileirarVenda(sale(), db)
  const results = await Promise.all([
    reservarVenda(scope, 'aba-1', 100, 10, db),
    reservarVenda(scope, 'aba-2', 100, 10, db),
  ])
  assert.equal(results.filter(Boolean).length, 1)
  const winner = results.find(Boolean)
  const recovered = await reservarVenda(scope, 'aba-3', 111, 10, db)
  assert.equal(recovered.attempts, 2)
  assert.equal(await concluirReserva(winner.id, winner.leaseToken, {
    status: 'synced', serverId: 'servidor', confirmedAt: 'agora',
  }, db), false)
  assert.equal(await concluirReserva(recovered.id, 'aba-3', {
    status: 'synced', serverId: 'servidor', confirmedAt: 'agora',
  }, db), true)
  assert.equal(await reservarVenda(scope, 'aba-4', 200, 10, db), undefined)
})

test('retries respect scheduled time and conflicts remain available for review', async () => {
  await enfileirarVenda(sale(), db)
  await reservarVenda(scope, 'a', 100, 10, db)
  await concluirReserva('venda-1', 'a', { status: 'pending', nextAttemptAt: 200, error: 'rede' }, db)
  assert.equal(await reservarVenda(scope, 'b', 199, 10, db), undefined)
  await reservarVenda(scope, 'b', 200, 10, db)
  await concluirReserva('venda-1', 'b', { status: 'conflict', error: 'acesso' }, db)
  assert.equal((await listarVendasLocais(scope, db))[0].status, 'conflict')
  assert.equal(await tentarVendaNovamente({ ...scope, userId: 'outro' }, 'venda-1', db), false)
  assert.equal(await tentarVendaNovamente(scope, 'venda-1', db), true)
  assert.equal((await reservarVenda(scope, 'c', 201, 10, db)).id, 'venda-1')
})

test('moving a draft to the queue removes the draft atomically', async () => {
  await salvarRascunho({
    ...scope, id: 'venda-1', itens: [], clienteId: 'c', vendedorId: 'v',
    tipoVenda: 'PRAZO', formaPagamento: 'DINHEIRO', prazoDias: 7, updatedAt: 'agora',
  }, db)
  assert.equal((await lerRascunho(scope, db)).id, 'venda-1')
  await enfileirarVenda(sale(), db)
  assert.equal(await lerRascunho(scope, db), undefined)
  assert.equal((await listarVendasLocais(scope, db))[0].status, 'pending')
})

test('conciliation reserves only an own stock conflict and preserves its original key', async () => {
  await enfileirarVenda(sale(), db)
  assert.equal(await reservarConciliacao(scope, 'venda-1', 'a', db), undefined)
  await reservarVenda(scope, 'sync', 100, 10, db)
  await concluirReserva('venda-1', 'sync', { status: 'conflict', error: 'Estoque insuficiente para o produto' }, db)
  assert.equal(await reservarConciliacao({ ...scope, userId: 'outro' }, 'venda-1', 'a', db), undefined)
  const claims = await Promise.all([
    reservarConciliacao(scope, 'venda-1', 'a', db),
    reservarConciliacao(scope, 'venda-1', 'b', db),
  ])
  assert.equal(claims.filter(Boolean).length, 1)
  const claim = claims.find(Boolean)
  assert.equal(claim.payload.p_chave, 'venda-1')
  await concluirReserva(claim.id, claim.leaseToken, { status: 'conflict', error: claim.lastError }, db)
  assert.equal((await listarVendasLocais(scope, db))[0].status, 'conflict')
})
