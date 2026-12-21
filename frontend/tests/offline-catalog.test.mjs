import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { OfflineDatabase } from '../src/offline/database.ts'
import { salvarCatalogo, lerCatalogo, limparCatalogo } from '../src/offline/catalog.ts'

let db
const scope = { tenantId: 'loja-a', userId: 'usuario-a' }
const catalogo = {
  clientes: [{ id: 'c1', tenant_id: 'loja-a' }],
  produtos: [{ id: 'p1', tenant_id: 'loja-a' }],
  vendedores: [{ id: 'v1', nome: 'Vendedor' }],
  loja: { id: 'loja-a', nome: 'Loja' },
  updatedAt: '2026-12-21T12:00:00.000Z',
}
beforeEach(() => { db = new OfflineDatabase('test-' + crypto.randomUUID()) })
afterEach(async () => { await db.delete() })

test('stores a complete snapshot scoped to tenant and operator', async () => {
  await salvarCatalogo(scope, catalogo, db)
  assert.deepEqual(await lerCatalogo(scope, db), catalogo)
  assert.equal(await lerCatalogo({ ...scope, userId: 'outro' }, db), undefined)
  assert.equal(await lerCatalogo({ ...scope, tenantId: 'outra' }, db), undefined)
  await limparCatalogo(scope, db)
  assert.equal(await lerCatalogo(scope, db), undefined)
})

test('rejects cross-tenant records and incomplete snapshots', async () => {
  await assert.rejects(salvarCatalogo(scope, {
    ...catalogo, produtos: [{ id: 'p2', tenant_id: 'outra' }],
  }, db), /outra loja/)
  await salvarCatalogo(scope, catalogo, db)
  await db.catalogs.delete([scope.tenantId, scope.userId, 'produtos'])
  assert.equal(await lerCatalogo(scope, db), undefined)
})
