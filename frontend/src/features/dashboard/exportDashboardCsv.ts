import { moeda, type DashboardExecutivo, type Intervalo } from './calculations'

const dataHora = new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})
const nomesForma: Record<string,string> = {PIX:'Pix',DINHEIRO:'Dinheiro',CARTAO:'Cartão',CHEQUE:'Cheque',TRANSFERENCIA:'Transferência'}

function celula(valor: string | number | null) {
  const texto = valor == null ? '' : String(valor)
  const seguro = /^[=+\-@]/.test(texto) && typeof valor === 'string' ? `'${texto}` : texto
  return `"${seguro.replace(/"/g,'""')}"`
}

function linha(valores: (string | number | null)[]) {
  return valores.map(celula).join(';')
}

export function exportarRelatorioDashboard(dados: DashboardExecutivo, intervalo: Intervalo) {
  const vendas = dados.serieFinanceira.reduce((s,p)=>s+Number(p.vendas),0)
  const entradas = dados.serieFinanceira.reduce((s,p)=>s+Number(p.entradas),0)
  const lucro = dados.serieFinanceira.reduce((s,p)=>s+Number(p.lucro),0)
  const linhas = [
    linha(['Relatório do Dashboard Executivo']),
    linha(['Período',intervalo.inicio,intervalo.fim]),
    linha(['Resumo executivo']),
    linha(['Total de vendas (bruto)',moeda(vendas)]),
    linha(['Gastos com entrada de mercadorias',moeda(entradas)]),
    linha(['Lucro (vendas - entradas)',moeda(lucro)]),
    '',
    linha(['Evolução financeira']),
    linha(['Período','Entradas / gastos','Vendas','Lucro','Margem']),
    ...dados.serieFinanceira.map(p=>linha([
      p.dia,moeda(p.entradas),moeda(p.vendas),moeda(p.lucro),
      p.vendas ? `${(p.lucro/p.vendas*100).toLocaleString('pt-BR',{maximumFractionDigits:1})}%` : '—',
    ])),
    '',
    linha(['Recebimentos detalhados']),
    linha(['Data/hora','Valor','Forma de pagamento','Chave/conta Pix','Cliente','Identificador','Venda referenciada','Pedidos abatidos','Observação']),
    ...dados.recebimentos.map(p=>linha([
      dataHora.format(new Date(p.data)),moeda(p.valor),nomesForma[p.forma] ?? p.forma,p.forma==='PIX' ? p.pixDestino ?? 'Não registrada' : '',
      p.cliente,p.id,p.vendaReferencia == null ? '' : `#${p.vendaReferencia}`,
      p.aplicacoes.map(a=>`#${a.numero} (${moeda(a.valor)})`).join(', '),p.observacao,
    ])),
  ]
  const arquivo = new Blob(['\uFEFF'+linhas.join('\r\n')],{type:'text/csv;charset=utf-8'})
  const url = URL.createObjectURL(arquivo)
  const link = document.createElement('a')
  link.href = url
  link.download = `dashboard-executivo-${intervalo.inicio}-${intervalo.fim}.csv`
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
