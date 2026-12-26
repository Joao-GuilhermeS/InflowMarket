import './recibo-local.css'

export type DadosReciboLocal = {
  loja: string
  cliente: string
  vendedor: string
  tipo: 'AVISTA' | 'PRAZO'
  pagamento: string
  pagamentos?: { forma: string; valor: number }[]
  pixContaNome?: string
  prazo: number | null
  total: number
  itens: { nome: string; unidade: string; quantidade: number; preco: number }[]
}

const moeda = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export function ReciboLocal({ id, data, recibo }: { id: string; data: string; recibo: DadosReciboLocal }) {
  return (
    <article className="local-receipt-print">
      <h1>{recibo.loja}</h1>
      <h2>Romaneio provisório</h2>
      <p>Registro local · sujeito à sincronização</p>
      <p>Referência {id}</p>
      <p>{new Date(data).toLocaleString('pt-BR')}</p>
      <p>Cliente {recibo.cliente}</p>
      <p>Vendedor {recibo.vendedor}</p>
      <table><thead><tr><th>Produto</th><th>Qtd.</th><th>Preço</th><th>Subtotal</th></tr></thead>
        <tbody>{recibo.itens.map((item, index) => <tr key={index}>
          <td>{item.nome}</td><td>{item.quantidade} {item.unidade}</td><td>{moeda(item.preco)}</td>
          <td>{moeda(item.quantidade * item.preco)}</td>
        </tr>)}</tbody>
      </table>
      <p><strong>Total {moeda(recibo.total)}</strong></p>
      <p>{recibo.tipo === 'PRAZO'
        ? `A prazo · ${recibo.prazo} dias`
        : recibo.pagamentos?.length
          ? `À vista · ${recibo.pagamentos.map(item => `${item.forma} ${moeda(item.valor)}`).join(' + ')}${recibo.pixContaNome ? ` · ${recibo.pixContaNome}` : ''}`
          : `À vista · ${recibo.pagamento}${recibo.pixContaNome ? ` · ${recibo.pixContaNome}` : ''}`}</p>
      <p>Comprovante operacional sem validade fiscal.</p>
    </article>
  )
}
