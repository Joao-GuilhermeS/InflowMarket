import { test } from 'node:test'
import assert from 'node:assert/strict'
import { intervaloPadrao, intervaloValido, inicioAnterior, variacao, ticket, agruparSerie } from '../src/features/dashboard/calculations.ts'
import { podeAcessarRota } from '../src/auth/permissions.ts'

test('períodos e comparação usam dias de calendário', () => {
  assert.deepEqual(intervaloPadrao('semana','2026-12-21'), {periodo:'semana',inicio:'2026-12-21',fim:'2026-12-21'})
  assert.equal(inicioAnterior({periodo:'mes',inicio:'2026-12-01',fim:'2026-12-21'}),'2026-11-10')
  assert.equal(intervaloValido({periodo:'personalizado',inicio:'2026-02-30',fim:'2026-03-01'}),false)
  assert.equal(intervaloValido({periodo:'personalizado',inicio:'2026-03-02',fim:'2026-03-01'}),false)
})
test('ticket e variação tratam ausência de vendas', () => {
  assert.equal(ticket(100,4),25)
  assert.equal(ticket(0,0),0)
  assert.equal(variacao(120,100),20)
  assert.equal(variacao(0,0),null)
  assert.equal(variacao(0,100),-100)
})
test('série inclui dias sem vendas e agrupa intervalos longos', () => {
  const serie = agruparSerie({periodo:'personalizado',inicio:'2026-12-01',fim:'2026-12-03'},[{dia:'2026-12-02',total:10}])
  assert.deepEqual(serie.map(p=>p.total),[0,10,0])
  const meses = agruparSerie({periodo:'ano',inicio:'2026-01-15',fim:'2026-12-21'},[{dia:'2026-02-01',total:42}])
  assert.equal(meses.length,12)
  assert.equal(meses[1].total,42)
})
test('dashboard restrito a gerente e desenvolvedor', () => {
  assert.equal(podeAcessarRota('GERENTE','/dashboard'),true)
  assert.equal(podeAcessarRota('DESENVOLVEDOR','/dashboard'),true)
  assert.equal(podeAcessarRota('VENDEDOR','/dashboard'),false)
  assert.equal(podeAcessarRota('VENDEDOR','/pdv'),true)
  assert.equal(podeAcessarRota(null,'/dashboard'),false)
})
