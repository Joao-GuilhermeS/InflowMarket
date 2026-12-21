import { FileText, Leaf } from 'lucide-react'
import type { RomaneioVenda } from '../../services/VendaService'
import { dataHora, dataCurta, formas, moeda } from '../financeiro/model'
import { quantidade } from './model'

export function RomaneioDocument({ venda, codigo, qr }: { venda: RomaneioVenda; codigo: string; qr: string }) {
  return <article className="rom-document">
    <header className="rom-document-header">
      <div className="rom-identity">{venda.tenantLogo ? <img src={venda.tenantLogo} alt={`Logo de ${venda.tenantNome}`} /> : <span className="rom-logo"><Leaf size={26}/></span>}
        <div><h2>{venda.tenantNome}</h2>{venda.tenantDocumento && <p>{venda.tenantDocumento}</p>}{venda.tenantTelefone && <p>{venda.tenantTelefone}</p>}{venda.tenantEndereco && <p>{venda.tenantEndereco}</p>}</div>
      </div>
      <div className="rom-code"><div><span className="rom-eyebrow">ROMANEIO DE VENDA</span><strong>{codigo}</strong><p>Emissão: {dataHora(venda.dataVenda)}</p>{venda.status === 'CANCELADA' && <span className="rom-badge rom-badge-danger">Cancelado</span>}</div>{qr && <img src={qr} alt="QR Code de consulta do romaneio" width={96} height={96}/>}</div>
    </header>
    <div className="rom-information">
      <section><h3><span>01</span> Cliente</h3><dl>
        {[['Cliente',venda.cliente],['CPF / CNPJ',venda.clienteDocumento],['Endereço',venda.clienteEndereco],['Telefone',venda.clienteTelefone]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v || 'Não informado'}</dd></div>)}
      </dl></section>
      <section><h3><span>02</span> Dados da venda</h3><dl>
        <div><dt>Venda</dt><dd>#{venda.numeroVenda}</dd></div><div><dt>Vendedor</dt><dd>{venda.vendedor}</dd></div>
        <div><dt>Pagamento</dt><dd>{venda.tipoVenda === 'PRAZO' ? `A prazo • ${venda.prazoDias} dias` : formas[venda.formaPagamento ?? ''] || 'À vista'}{venda.dataVencimento ? ` • Vence ${dataCurta(venda.dataVencimento)}` : ''}</dd></div>
      </dl></section>
    </div>
    <section className="rom-checklist"><div className="rom-section-heading"><h3><FileText size={17}/> Produtos da venda</h3><span className="rom-badge">{venda.itens.length} produtos</span></div>
      <div className="rom-items-table"><table><thead><tr><th>Produto</th><th>Quantidade</th><th>Valor unitário</th><th>Total</th></tr></thead>
        <tbody>{venda.itens.map(i=><tr key={i.id}><td><strong>{i.produto}</strong><small>{i.unidade}</small></td><td>{quantidade(i.quantidade)}</td><td>{moeda(i.precoUnitario)}</td><td>{moeda(i.valorTotal)}</td></tr>)}</tbody></table></div>
      <div className="rom-document-total"><span>Total da venda</span><strong>{moeda(venda.valorTotal)}</strong><small>Saldo devedor atual: {moeda(venda.saldo)}</small></div>
    </section>
    <footer className="rom-document-footer"><span>Documento sem valor fiscal.</span><span>{codigo}</span></footer>
  </article>
}
