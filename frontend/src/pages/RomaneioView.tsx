import { useEffect, useState } from 'react'
import { ArrowLeft, Download, Mail, MessageCircle, Printer } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { podeGerenciarAdministracao } from '../auth/permissions'
import { buscarRomaneio, type RomaneioVenda } from '../services/VendaService'
import { codigoRomaneio } from '../features/romaneio/model'
import { CancelamentoDialog } from '../features/romaneio/CancelamentoDialog'
import { DevolucaoDialog } from '../features/romaneio/DevolucaoDialog'
import { RomaneioDocument } from '../features/romaneio/RomaneioDocument'
import { gerarRomaneioPdf } from '../features/romaneio/gerarRomaneioPdf'
import '../features/romaneio/romaneio.css'

export default function RomaneioView() {
  const { id } = useParams()
  return <RomaneioScreen key={id} id={id}/>
}
function RomaneioScreen({ id }: { id?: string }) {
  const { usuario } = useAuth()
  const location = useLocation()
  const origem = (location.state as { retornoRelatorio?: string } | null)?.retornoRelatorio
  const retorno = typeof origem === 'string' && /^\/relatorio-diario(?:\?|$)/.test(origem) ? origem : '/vendas'
  const [venda,setVenda] = useState<RomaneioVenda | null>(null)
  const [erro,setErro] = useState('')
  const [aviso,setAviso] = useState('')
  const [versao,setVersao] = useState(0)
  const [modal,setModal] = useState<'cancelar'|'devolver'|null>(null)
  const [pdf,setPdf] = useState<File | null>(null)
  const [opcoesPdf,setOpcoesPdf] = useState(false)
  const [imprimindo,setImprimindo] = useState(false)
  useEffect(()=>{
    let ativo = true
    if (id) buscarRomaneio(id).then(v=>{if(ativo){setVenda(v);setErro('')}}).catch((e: unknown)=>{if(ativo)setErro(e instanceof Error ? e.message : 'Romaneio indisponível.')})
    return ()=>{ativo=false}
  },[id,versao])
  useEffect(()=>{
    let ativo = true
    setPdf(null)
    if (venda) gerarRomaneioPdf(venda).then(arquivo=>{if(ativo)setPdf(arquivo)}).catch(()=>{if(ativo)setAviso('Não foi possível gerar o PDF. Tente recarregar o romaneio.')})
    return ()=>{ativo=false}
  },[venda])
  async function compartilharPdf() {
    if (!pdf) return
    if (navigator.canShare?.({ files: [pdf] }) && navigator.share) {
      try { await navigator.share({ files: [pdf], title: pdf.name }); setOpcoesPdf(false); return }
      catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return }
    }
    setOpcoesPdf(v=>!v)
  }
  function baixarPdf() {
    if (!pdf) return
    const endereco = URL.createObjectURL(pdf)
    const link = document.createElement('a')
    link.href = endereco; link.download = pdf.name; link.click()
    window.setTimeout(()=>URL.revokeObjectURL(endereco), 60_000)
  }
  async function imprimir() {
    setImprimindo(true)
    try {
      await document.fonts.ready
      await Promise.all([...document.querySelectorAll<HTMLImageElement>('.rom-document img')].map(i=>i.decode().catch(()=>undefined)))
      window.print()
    } finally {setImprimindo(false)}
  }
  function salvo(mensagem: string) {setModal(null);setAviso(mensagem);setVersao(v=>v+1)}
  if (!id || erro) return <section className="romaneio-page"><Link to={retorno}>Voltar</Link><p role="alert">{erro || 'Venda não informada.'}</p><button onClick={()=>setVersao(v=>v+1)}>Tentar novamente</button></section>
  if (!venda) return <p role="status">Carregando romaneio…</p>
  const codigo = codigoRomaneio(venda)
  const admin = podeGerenciarAdministracao(usuario?.perfil ?? null) && venda.status !== 'CANCELADA'
  const texto = `Olá, ${venda.cliente}. Segue o romaneio ${codigo} de ${venda.tenantNome}.`
  return <section className="romaneio-page">
    <header className="rom-page-heading rom-no-print"><div>
      <Link className="rom-back" to={retorno}><ArrowLeft size={16}/> {retorno === '/vendas' ? 'Voltar às vendas' : 'Voltar ao relatório'}</Link>
      <span className="rom-eyebrow">DOCUMENTO DE VENDA</span><h1>Romaneio <span>#{venda.numeroRomaneio}</span></h1><p>Produtos e dados da venda.</p>
    </div><div className="rom-actions">
      <button className="rom-primary" disabled={imprimindo} onClick={imprimir}><Printer size={16}/> Imprimir romaneio / PDF</button>
      <div className="rom-share">
        <button disabled={!pdf} onClick={()=>void compartilharPdf()} aria-expanded={opcoesPdf}>{pdf ? 'Enviar / compartilhar' : 'Preparando PDF…'}</button>
        {opcoesPdf && pdf && <div>
          <p>Baixe o PDF e anexe-o à mensagem.</p>
          <button onClick={baixarPdf}><Download size={16}/> Baixar PDF</button>
          <a onClick={baixarPdf} href={`mailto:${venda.clienteEmail ?? ''}?subject=${encodeURIComponent(codigo)}&body=${encodeURIComponent(texto)}`}><Mail size={16}/> Baixar e abrir e-mail</a>
          <a onClick={baixarPdf} href={`https://wa.me/${venda.clienteTelefone ? (()=>{const n=venda.clienteTelefone.replace(/\D/g,'');return n.length>11 && n.startsWith('55') ? n : '55'+n})() : ''}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={16}/> Baixar e abrir WhatsApp</a>
        </div>}
      </div>
    </div></header>
    {aviso && <p className="rom-notice rom-no-print" role="status">{aviso}</p>}
    {admin && <div className="rom-actions rom-no-print">
      <button onClick={()=>setModal('devolver')}>Registrar devolução</button>
      {venda.tipoVenda === 'PRAZO' && venda.valorPago === 0 && venda.saldo === venda.valorTotal && <button onClick={()=>setModal('cancelar')}>Cancelar venda</button>}
    </div>}
    <RomaneioDocument venda={venda}/>
    {modal === 'cancelar' && <CancelamentoDialog id={id} onClose={()=>setModal(null)} onSaved={()=>salvo('Venda cancelada.')}/>}
    {modal === 'devolver' && <DevolucaoDialog venda={venda} onClose={()=>setModal(null)} onSaved={()=>salvo('Devolução registrada.')}/>}
  </section>
}
