import { useEffect, useState } from 'react'
import { ArrowLeft, Copy, Mail, MessageCircle, PackageCheck, Printer, RotateCcw, Truck } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { podeGerenciarAdministracao } from '../auth/permissions'
import { buscarRomaneio } from '../services/VendaService'
import type { RomaneioVenda } from '../services/VendaService'
import { carregarOperacao } from '../services/RomaneioService'
import { codigoRomaneio, resumoOperacao } from '../features/romaneio/model'
import type { OperacaoRomaneio, TipoRegistro } from '../features/romaneio/model'
import { OperationDialog } from '../features/romaneio/OperationDialog'
import { CancelamentoDialog } from '../features/romaneio/CancelamentoDialog'
import { RomaneioDocument } from '../features/romaneio/RomaneioDocument'
import '../features/romaneio/romaneio.css'

export default function RomaneioView() {
  const { id } = useParams()
  return <RomaneioScreen key={id} id={id} />
}
function RomaneioScreen({ id }: { id?: string }) {
  const { usuario } = useAuth()
  const [venda, setVenda] = useState<RomaneioVenda | null>(null)
  const [operacao, setOperacao] = useState<OperacaoRomaneio>({ registros: [], devolvidos: {} })
  const [carregando, setCarregando] = useState(true)
  const [atualizando, setAtualizando] = useState(false)
  const [erro, setErro] = useState('')
  const [erroOperacao, setErroOperacao] = useState('')
  const [aviso, setAviso] = useState('')
  const [versao, setVersao] = useState(0)
  const [modal, setModal] = useState<TipoRegistro | null>(null)
  const [cancelando, setCancelando] = useState(false)
  const [qr, setQr] = useState('')
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState('todos')
  const [imprimindo, setImprimindo] = useState(false)
  const url = `${window.location.origin}/vendas/${encodeURIComponent(id ?? '')}/romaneio`
  useEffect(() => {
    let ativo = true
    if (!id) return
    Promise.allSettled([buscarRomaneio(id), carregarOperacao(id)]).then(([documento, historico]) => {
      if (!ativo) return
      if (documento.status === 'fulfilled') { setVenda(documento.value); setErro('') }
      else setErro(documento.reason instanceof Error ? documento.reason.message : 'Não foi possível carregar o romaneio.')
      if (historico.status === 'fulfilled') { setOperacao(historico.value); setErroOperacao('') }
      else setErroOperacao(historico.reason instanceof Error ? historico.reason.message : 'Histórico operacional indisponível.')
      setCarregando(false); setAtualizando(false)
    })
    return () => { ativo = false }
  }, [id, versao])
  useEffect(() => {
    let ativo = true
    import('qrcode').then(m => m.toDataURL(url, { width: 128, margin: 4, errorCorrectionLevel: 'M', color: { dark: '#0F2C59', light: '#FFFFFF' } })).then(imagem => { if (ativo) setQr(imagem) }).catch(() => { if (ativo) setAviso('QR Code indisponível. Use o endereço de consulta do documento.') })
    return () => { ativo = false }
  }, [url])
  function recarregar() { setAtualizando(true); setVersao(v => v + 1) }
  async function imprimir() {
    setImprimindo(true)
    try {
      await document.fonts.ready
      await Promise.all([...document.querySelectorAll<HTMLImageElement>('.rom-document img')].map(img => img.decode().catch(() => undefined)))
      window.print()
    } finally { setImprimindo(false) }
  }
  if (!id) return <p className="rom-error" role="alert">Identificador da venda não informado.</p>
  if (carregando) return <p className="rom-loading" role="status">Carregando documento e registros operacionais…</p>
  if (erro || !venda) return <section className="romaneio-page"><Link to="/vendas">Voltar às vendas</Link><p className="rom-error" role="alert">{erro || 'Romaneio indisponível.'}</p><button onClick={recarregar}>Tentar novamente</button></section>
  const resumo = resumoOperacao(venda, operacao)
  const codigo = codigoRomaneio(venda)
  const podeEditar = !!usuario && !erroOperacao && venda.status !== 'CANCELADA'
  const podeDevolver = podeEditar && podeGerenciarAdministracao(usuario?.perfil ?? null)
  const podeCancelar = podeDevolver && !atualizando && venda.tipoVenda === 'PRAZO' &&
    venda.valorPago === 0 && venda.saldo === venda.valorTotal &&
    !operacao.registros.some(r => r.tipo !== 'OBSERVACAO') &&
    !Object.values(operacao.devolvidos).some(q => q > 0)
  const textoCompartilhado = `Romaneio ${codigo} • ${venda.tenantNome}\nCliente: ${venda.cliente}\nConsulte com acesso à loja: ${url}`
  const statusClasse = resumo.status === 'Concluído' || resumo.status === 'Devolvido' ? 'success' : resumo.status === 'Cancelado' ? 'danger' : 'warning'
  return <section className="romaneio-page">
    <header className="rom-page-heading rom-no-print"><div><Link className="rom-back" to="/vendas"><ArrowLeft size={16} /> Voltar às vendas</Link><span className="rom-eyebrow">OPERAÇÃO & DOCUMENTOS</span><h1>Romaneio <span>#{venda.numeroRomaneio}</span></h1><p>Conferência de produtos, entregas e devoluções em um só lugar.</p></div><div className="rom-actions"><button disabled={imprimindo} className="rom-primary" onClick={imprimir}><Printer size={16} />{imprimindo ? 'Preparando…' : 'Imprimir romaneio / PDF'}</button><details className="rom-share"><summary>Enviar / compartilhar</summary><div><a href={`mailto:${venda.clienteEmail ?? ''}?subject=${encodeURIComponent(`Romaneio ${codigo}`)}&body=${encodeURIComponent(textoCompartilhado)}`}><Mail size={16} /> E-mail</a><a href={`https://wa.me/${venda.clienteTelefone ? (() => { const n = venda.clienteTelefone.replace(/\D/g, ''); return n.length > 11 && n.startsWith('55') ? n : `55${n}` })() : ''}?text=${encodeURIComponent(textoCompartilhado)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> WhatsApp</a><button onClick={async () => { try { await navigator.clipboard.writeText(url); setAviso('Link de consulta copiado. O destinatário precisa ter acesso à loja.') } catch { setAviso(`Copie o endereço: ${url}`) } }}><Copy size={16} /> Copiar link</button></div></details></div></header>
    {erroOperacao && <div className="rom-error rom-no-print" role="alert">{erroOperacao}<button onClick={recarregar}>Tentar novamente</button></div>}
    {aviso && <p className="rom-notice rom-no-print" role="status">{aviso}</p>}
    <div className="rom-operation-bar rom-no-print"><div><span className={`rom-badge rom-badge-${statusClasse}`}>{resumo.status}</span><small>{resumo.itens.filter(i => i.pendente === 0).length} de {resumo.itens.length} produtos com entrega completa</small></div><div className="rom-actions"><button disabled={!podeEditar || atualizando} onClick={() => setModal('SAIDA')}><Truck size={16} /> Registrar saída</button><button disabled={!podeEditar || atualizando || !resumo.itens.some(i => i.pendente > 0)} onClick={() => setModal('ENTREGA')}><PackageCheck size={16} /> Registrar entrega</button><button disabled={!podeDevolver || atualizando || !resumo.itens.some(i => i.disponivelDevolucao > 0)} onClick={() => setModal('DEVOLUCAO')}><RotateCcw size={16} /> Registrar devolução</button></div></div>
    {podeCancelar && <div className="rom-actions rom-no-print">
      <button type="button" onClick={() => setCancelando(true)}>Cancelar venda</button>
    </div>}
    <RomaneioDocument venda={venda} operacao={operacao} resumo={resumo} codigo={codigo} qr={qr} busca={busca} setBusca={setBusca} filtro={filtro} setFiltro={setFiltro} podeEditar={podeEditar} atualizando={atualizando} statusClasse={statusClasse} onObservacao={() => setModal('OBSERVACAO')} />
    {cancelando && <CancelamentoDialog id={id} onClose={() => setCancelando(false)}
      onSaved={() => { setCancelando(false); setAviso('Venda cancelada.'); recarregar() }} />}
    {modal && <OperationDialog venda={venda} operacao={operacao} tipo={modal} onClose={() => setModal(null)} onSaved={() => { setModal(null); setAviso('Operação registrada. Quantidades e saldos atualizados.'); recarregar() }} />}
  </section>
}
