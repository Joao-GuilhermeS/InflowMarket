import assert from 'node:assert/strict'
import { test } from 'node:test'
import { criarGrant, validarGrant } from '../src/offline/session.ts'

const usuario = { id: 'u1', auth_user_id: 'a1', tenant_id: 't1', nome: 'Ana', email: 'ana@example.com', perfil: 'VENDEDOR' }

test('offline access expires eight hours after online verification', () => {
  const grant = criarGrant(usuario, 1000)
  assert.equal(validarGrant(grant, 1000), true)
  assert.equal(validarGrant(grant, grant.expiresAt - 1), true)
  assert.equal(validarGrant(grant, grant.expiresAt), false)
  assert.equal(validarGrant(grant, 999), false)
})

test('requires a store and a valid profile and rejects extended grants', () => {
  assert.equal(criarGrant({ ...usuario, tenant_id: null }, 1000), undefined)
  const grant = criarGrant(usuario, 1000)
  assert.equal(validarGrant({ ...grant, expiresAt: grant.expiresAt + 1 }, 1000), false)
  assert.equal(validarGrant({ ...grant, usuario: { ...usuario, perfil: 'ADMIN' } }, 1000), false)
})
