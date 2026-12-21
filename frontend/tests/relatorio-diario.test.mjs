import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agruparVendas, dataValida, diaDaVenda, diaSeguinte, inicioDoDia } from '../src/features/relatorio-diario/model.ts'

test('dias e limites usam o fuso de São Paulo', () => {
  assert.equal(diaDaVenda('2026-10-02T02:59:59Z'), '2026-10-01')
  assert.equal(inicioDoDia('2026-10-02'), '2026-10-02T03:00:00.000Z')
  assert.equal(inicioDoDia('2018-11-04'), '2018-11-04T03:00:00.000Z')
  assert.equal(diaSeguinte('2024-02-29'), '2024-03-01')
  assert.equal(dataValida('2025-02-29'), false)
})

test('agrupa por dia e ordena clientes alfabeticamente dentro do dia', () => {
  const venda = (id, numero, nome, data_venda, valor_total) => ({
    id, numero, cliente: { nome }, data_venda, valor_total, item_venda: [],
  })
  const grupos = agruparVendas([
    venda('1', 1, 'Zé', '2026-10-02T12:00:00Z', 0.1),
    venda('2', 2, 'Ágata', '2026-10-02T13:00:00Z', 0.2),
    venda('3', 3, 'Ana', '2026-10-02T02:59:59Z', 10),
  ])
  assert.deepEqual(grupos.map(g => g.dia), ['2026-10-02', '2026-10-01'])
  assert.deepEqual(grupos[0].pedidos.map(p => p.id), ['2', '1'])
  assert.equal(grupos[0].total, 0.3)
})
