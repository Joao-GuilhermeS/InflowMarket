import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resumoExtrato, filtrarExtrato, valorMovimentacao } from '../src/features/financeiro/statement.ts'
import { extrato } from '../src/features/financeiro/model.ts'
import { gerarCSV } from '../src/features/financeiro/exports.ts'
import { codigoRomaneio, saldoDevolucao } from '../src/features/romaneio/model.ts'

const compra={id:'v-v1',clienteId:'c1',data:'2026-10-01T12:00:00-03:00',descricao:'Compra a prazo',pedido:'#101',valor:100,saldo:100,forma:'—'}
const parcial={id:'p-p1',clienteId:'c1',data:'2026-10-03T12:00:00-03:00',descricao:'Pagamento parcial',pedido:'#101',valor:-40,saldo:60,forma:'PIX',pagamentoId:'p1'}
test('extrato mantém abertura e saldo real com pagamentos filtrados',()=>{
  assert.deepEqual(resumoExtrato([compra,parcial],'2026-10-02','2026-10-31'),{anterior:100,creditos:40,debitos:0,final:60})
  assert.deepEqual(resumoExtrato([compra,parcial],'2026-11-01','2026-11-01'),{anterior:60,creditos:0,debitos:0,final:60})
  const filtrados=filtrarExtrato([compra,parcial],'','','pagamentos','pix')
  assert.equal(filtrados.length,1);assert.equal(filtrados[0].saldo,60)
  assert.equal(valorMovimentacao(parcial),40);assert.equal(valorMovimentacao(compra),-100)
  assert.equal(filtrarExtrato([compra,parcial],'2026-11-01','2026-10-01','todas','').length,0)
})
test('CSV protege fórmulas e separa crédito e débito em colunas numéricas',()=>{
  const csv=gerarCSV([{...parcial,descricao:'=HYPERLINK("malicioso")'}])
  assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes("'=HYPERLINK"));assert.ok(csv.includes('"40,00";"";"60,00"'))
})
const venda={numeroRomaneio:9,dataVenda:'2026-01-01T01:00:00Z',status:'EM_ABERTO',itens:[{id:'i1',produto:'Arroz',quantidade:5,unidade:'kg',precoUnitario:10,valorTotal:50}]}
test('romaneio identifica documento e limita devoluções',()=>{
  assert.equal(codigoRomaneio(venda),'ROM-2025-0009')
  assert.equal(saldoDevolucao(5,2),3)
  assert.equal(saldoDevolucao(5,5),0)
  assert.equal(saldoDevolucao(1,2),0)
})
test('devolução mista abate apenas a dívida e informa o estorno',()=>{
  const eventos=extrato({clientes:[],vendas:[{id:'v1',cliente_id:'c1',numero:101,data_venda:compra.data,tipo_venda:'PRAZO',status:'PAGA',valor_total:100}],pagamentos:[{id:'p1',cliente_id:'c1',data:parcial.data,valor:40,forma_pagamento:'PIX',status:'REGISTRADO'}],aplicacoes:[],devolucoes:[{id:'d1',venda_id:'v1',valor_total:80,valor_abatido:60,valor_estornado:20,estorno_externo:true,status:'REGISTRADA',data:'2026-10-04T12:00:00-03:00'}]},'c1')
  assert.equal(eventos.at(-1).valor,-60);assert.equal(eventos.at(-1).saldo,0);assert.match(eventos.at(-1).descricao,/Estorno externo/)
})
test('eventos usam instantes reais ao ordenar datas com fusos diferentes',()=>{
  const eventos=extrato({clientes:[],vendas:[{id:'v1',cliente_id:'c1',numero:1,data_venda:'2026-10-01T10:00:00+02:00',tipo_venda:'PRAZO',status:'EM_ABERTO',valor_total:100}],pagamentos:[{id:'p1',cliente_id:'c1',data:'2026-10-01T09:00:00Z',valor:40,forma_pagamento:'PIX',status:'REGISTRADO'}],aplicacoes:[],devolucoes:[]},'c1')
  assert.deepEqual(eventos.map(e=>e.saldo),[100,60])
})
