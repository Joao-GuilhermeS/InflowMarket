import test from 'node:test'
import assert from 'node:assert/strict'
import { crc16Pix, generatePixPayload } from '../src/utils/pix.ts'

test('QR Pix usa a chave selecionada e o total atualizado da compra', () => {
  const primeiro = generatePixPayload({
    pixKey: 'financeiro@loja.test',
    receiverName: 'Loja Financeira',
    city: 'Sao Paulo',
    amount: 125.5,
    txid: 'PDV1234567890',
  })
  const segundaConta = generatePixPayload({
    pixKey: '+5511999999999',
    receiverName: 'Loja Financeira',
    city: 'Sao Paulo',
    amount: 125.5,
    txid: 'PDV1234567890',
  })
  const novoTotal = generatePixPayload({
    pixKey: 'financeiro@loja.test',
    receiverName: 'Loja Financeira',
    city: 'Sao Paulo',
    amount: 130,
    txid: 'PDV1234567890',
  })

  assert.notEqual(primeiro, segundaConta)
  assert.notEqual(primeiro, novoTotal)
  assert.match(primeiro, /125\.50/)
  assert.match(novoTotal, /130\.00/)
  assert.equal(primeiro.slice(-4), crc16Pix(primeiro.slice(0, -4)))
})

test('geração rejeita valor de compra inválido', () => {
  assert.throws(() => generatePixPayload({
    pixKey: 'financeiro@loja.test',
    receiverName: 'Loja Financeira',
    city: 'Sao Paulo',
    amount: 0,
    txid: 'PDV1234567890',
  }), /Dados PIX inválidos/)
})
