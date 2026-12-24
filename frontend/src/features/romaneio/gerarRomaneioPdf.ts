import type { RomaneioVenda } from '../../services/VendaService'
import { generatePixPayload } from '../../utils/pix'
import { codigoRomaneio } from './model'

export async function gerarRomaneioPdf(venda: RomaneioVenda): Promise<File> {
  const [{ jsPDF }, { default: autoTable }, qrcode] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), import('qrcode'),
  ])
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a5' })
  const dinheiro = (valor: number) => valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  const qtd = (valor: number) => valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })
  const largura = pdf.internal.pageSize.getWidth()
  pdf.setFontSize(15).setFont('helvetica', 'bold').text(venda.tenantNome, 8, 13, { maxWidth: largura - 65 })
  pdf.setFontSize(9).setFont('helvetica', 'normal')
  pdf.text(`Romaneio ${codigoRomaneio(venda)}`, largura - 8, 12, { align: 'right' })
  pdf.text(`Pedido ${String(venda.numeroVenda).padStart(6, '0')} | ${new Date(venda.dataVenda).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`, largura - 8, 17, { align: 'right' })
  const loja = [venda.tenantEndereco, venda.tenantEmail, venda.tenantTelefone].filter(Boolean).join(' | ')
  const linhasLoja: string[] = pdf.splitTextToSize(loja || ' ', largura - 16)
  pdf.text(linhasLoja, 8, 20)
  let y = 23 + linhasLoja.length * 4
  pdf.text(`Situação: ${venda.status} | Vendedor: ${venda.vendedor}`, 8, y)
  y += 6
  pdf.setFont('helvetica', 'bold').text('Dados do cliente', 8, y)
  pdf.setFont('helvetica', 'normal')
  const cliente: string[] = pdf.splitTextToSize([
    `Nome: ${venda.cliente} | Cidade: ${venda.clienteCidade || '—'}`,
    `Endereço: ${venda.clienteEndereco || '—'} | Bairro: ${venda.clienteBairro || '—'} | CEP: ${venda.clienteCep || '—'}`,
    `CNPJ / CPF: ${venda.clienteDocumento || '—'}`,
  ].join('\n'), largura - 16)
  pdf.text(cliente, 8, y + 5)
  y += 7 + cliente.length * 4
  autoTable(pdf, {
    startY: y, margin: { left: 8, right: 8, top: 8, bottom: 8 },
    head: [['Código', 'Descrição do produto', 'Unid.', 'Qtd.', 'Vlr. Unit.', 'Total']],
    body: venda.itens.map(i => [i.produtoCodigo || i.produtoId.slice(0, 8), i.produto, i.unidade, qtd(i.quantidade), dinheiro(i.precoUnitario), dinheiro(i.valorTotal)]),
    foot: [['TOTAL BRUTO', '', '', qtd(venda.itens.reduce((s, i) => s + i.quantidade, 0)), '', dinheiro(venda.valorTotal)]],
    styles: { fontSize: 8, cellPadding: 1.5 }, headStyles: { fillColor: [3, 105, 161] },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42] },
  })
  y = (pdf as typeof pdf & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
  let pix: string | undefined
  try {
    if (venda.formaPagamento !== 'COMPOSTO' && venda.pixKey && venda.pixName && venda.pixCity) pix = generatePixPayload({ pixKey: venda.pixKey, receiverName: venda.pixName, city: venda.pixCity, amount: venda.valorTotal, txid: 'PED' + String(venda.numeroVenda).padStart(6, '0') })
  } catch { /* Dados PIX incompletos */ }
  if (y + 32 > pdf.internal.pageSize.getHeight() - 8) { pdf.addPage(); y = 12 }
  pdf.setFontSize(9).setFont('helvetica', 'normal').text('Obrigado pela preferência. Documento sem valor fiscal.', 8, y)
  pdf.setFont('helvetica', 'bold').text(`LÍQUIDO: ${dinheiro(venda.valorTotal)}`, largura - 8, y, { align: 'right' })
  if (pix) {
    const imagem = await qrcode.toDataURL(pix, { width: 180, margin: 2 })
    pdf.text('Pague com PIX', 8, y + 6)
    pdf.addImage(imagem, 'PNG', 8, y + 8, 22, 22)
  } else if (venda.formaPagamento === 'COMPOSTO') {
    pdf.text('Pagamento composto; consulte as movimentações para ver o detalhamento.', 8, y + 6)
  }
  return new File([pdf.output('blob')], `romaneio-${codigoRomaneio(venda)}.pdf`, { type: 'application/pdf' })
}
