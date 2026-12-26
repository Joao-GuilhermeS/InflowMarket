import { QRCodeSVG } from 'qrcode.react'
import type { RomaneioVenda } from '../../services/VendaService'
import { generatePixPayload } from '../../utils/pix'
const dinheiro = (n: number) => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n)
const qtd = (n: number) => n.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:3})
export function RomaneioDocument({venda}: {venda: RomaneioVenda}) {
  let pix = ''
  try { if (venda.formaPagamento !== 'COMPOSTO' && venda.pixKey && venda.pixName && venda.pixCity) pix=generatePixPayload({pixKey:venda.pixKey,receiverName:venda.pixName,city:venda.pixCity,amount:venda.valorTotal,txid:'PED'+String(venda.numeroVenda).padStart(6,'0')}) } catch { /* Dados incompletos */ }
  const quantidade = venda.itens.reduce((s,i)=>s+i.quantidade,0)
  return <article className="rom-document w-[210mm] max-w-full bg-white text-slate-900">
    <header className="rom-print-header">
      <div className="rom-brand">{venda.tenantLogo ? <img src={venda.tenantLogo} alt={'Logo de '+venda.tenantNome}/> : <strong>{venda.tenantNome}</strong>}</div>
      <div><strong>{venda.tenantNome}</strong><p>{venda.tenantEndereco}</p><p>e-mail: {venda.tenantEmail || '—'} | Phone: {venda.tenantTelefone || '—'}</p></div>
      <div className="rom-print-order"><strong>PED: N° {String(venda.numeroVenda).padStart(6,'0')}</strong><strong>{new Date(venda.dataVenda).toLocaleDateString('pt-BR')}</strong><p>Situação: {venda.status}</p><p>Vendedor: {venda.vendedor}</p></div>
    </header>
    <section className="rom-client bg-slate-50"><h3>Dados do cliente</h3><p>Nome: {venda.cliente} | Cidade: {venda.clienteCidade || '—'}</p><p>Endereço: {venda.clienteEndereco || '—'} | Bairro: {venda.clienteBairro || '—'} | CEP: {venda.clienteCep || '—'}</p><p>CNPJ / CPF: {venda.clienteDocumento || '—'}</p></section>
    <section><h3>Itens do pedido</h3><div className="rom-items-table"><table><thead><tr><th>Código</th><th>Descrição do Produto</th><th className="rom-center">Unid.</th><th>Qtd.</th><th>Vlr. Unit.</th><th>Total</th></tr></thead>
    <tbody>{venda.itens.map(i=><tr key={i.id}><td>{i.produtoCodigo || i.produtoId.slice(0,8)}</td><td>{i.produto}</td><td className="rom-center">{i.unidade}</td><td>{qtd(i.quantidade)}</td><td>{dinheiro(i.precoUnitario)}</td><td><strong>{dinheiro(i.valorTotal)}</strong></td></tr>)}
    </tbody><tfoot><tr><td colSpan={3}>TOTAL BRUTO</td><td>{qtd(quantidade)}</td><td></td><td>{dinheiro(venda.valorTotal)}</td></tr></tfoot></table></div></section>
    <footer className="rom-print-footer"><div className="rom-notes"><strong>Observações:</strong><p>Obrigado pela preferência. Documento sem valor fiscal.</p></div>
    <div className="rom-pix">{venda.formaPagamento === 'COMPOSTO'
      ? <><strong>Pagamento composto</strong><small>Consulte as movimentações para ver o detalhamento.</small></>
      : <><strong>Pague com PIX</strong>{pix ? <><QRCodeSVG value={pix} size={96} level="M"/><button className="rom-no-print" onClick={()=>void navigator.clipboard.writeText(pix)}>Copiar PIX</button></> : <small>PIX indisponível</small>}</>}
    </div>
    <div className="rom-net bg-sky-50"><strong>LÍQUIDO:</strong><b>{dinheiro(venda.valorTotal)}</b></div></footer>
  </article>
}
