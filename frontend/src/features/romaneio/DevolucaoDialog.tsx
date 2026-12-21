import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { RomaneioVenda } from '../../services/VendaService'
import { carregarDevolvidos, registrarDevolucao } from '../../services/RomaneioService'
import { moeda } from '../financeiro/model'
import { quantidade, saldoDevolucao } from './model'

export function DevolucaoDialog({ venda, onClose, onSaved }: { venda: RomaneioVenda; onClose: () => void; onSaved: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const trava = useRef(false)
  const [chave] = useState(()=>crypto.randomUUID())
  const [instante] = useState(()=>new Date().toISOString())
  const [devolvidos,setDevolvidos] = useState<Record<string,number> | null>(null)
  const [valores,setValores] = useState<Record<string,string>>({})
  const [motivo,setMotivo] = useState('')
  const [confirmado,setConfirmado] = useState(false)
  const [erro,setErro] = useState('')
  const [salvando,setSalvando] = useState(false)
  useEffect(()=>{const d=dialog.current!;d.showModal();return ()=>d.close()},[])
  useEffect(()=>{let ativo=true;carregarDevolvidos(venda.id).then(d=>{if(ativo)setDevolvidos(d)}).catch((e:unknown)=>{if(ativo)setErro(e instanceof Error ? e.message : 'Falha ao consultar devoluções.')});return ()=>{ativo=false}},[venda.id])
  const itens = venda.itens.map(i=>({...i,disponivel:saldoDevolucao(i.quantidade,devolvidos?.[i.id] ?? 0)})).filter(i=>i.disponivel>0)
  const total = itens.reduce((s,i)=>s+Math.round(Number(valores[i.id] || 0)*i.precoUnitario*100),0)/100
  const estorno = Math.max(0,Math.round((total-venda.saldo)*100)/100)
  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (trava.current || !devolvidos) return
    const selecionados = itens.map(i=>({item_id:i.id,quantidade:Number(valores[i.id] || 0)})).filter(i=>i.quantidade>0)
    if (!selecionados.length || !motivo.trim()) {setErro('Informe produtos e motivo.');return}
    trava.current=true;setSalvando(true);setErro('')
    try {await registrarDevolucao(venda.id,instante,{observacao:motivo.trim(),estorno_confirmado:confirmado,itens:selecionados},chave);onSaved()}
    catch(e) {setErro(e instanceof Error ? e.message : 'Falha ao registrar devolução.')}
    finally {trava.current=false;setSalvando(false)}
  }
  return <dialog ref={dialog} className="rom-dialog" aria-labelledby="devolucao-title" onCancel={e=>{e.preventDefault();if(!salvando)onClose()}}>
    <form onSubmit={salvar}><header><h2 id="devolucao-title">Registrar devolução</h2><button type="button" aria-label="Fechar" disabled={salvando} onClick={onClose}><X size={18}/></button></header>
      <fieldset disabled={salvando}>
        {!devolvidos && !erro && <p>Consultando produtos…</p>}
        {devolvidos && !itens.length && <p>Não há produtos disponíveis para devolução.</p>}
        {!!itens.length && <div className="rom-form-items"><div><strong>Produtos</strong><button type="button" onClick={()=>setValores(Object.fromEntries(itens.map(i=>[i.id,String(i.disponivel)])))}>Preencher saldo</button></div>
          {itens.map(i=><label key={i.id}><span>{i.produto}<small>Disponível: {quantidade(i.disponivel)} {i.unidade}</small></span>
          <input type="number" aria-label={`Quantidade de ${i.produto}`} min="0" max={i.disponivel} step="0.001" value={valores[i.id] ?? ''} placeholder="0" onChange={e=>setValores({...valores,[i.id]:e.target.value})}/></label>)}</div>}
        <label>Motivo da devolução<textarea required maxLength={2000} value={motivo} onChange={e=>setMotivo(e.target.value)}/></label>
        <div className="rom-notice"><p>Total: {moeda(total)}</p><p>Abatimento da dívida: {moeda(Math.min(total,venda.saldo))}</p><p>Estorno externo: {moeda(estorno)}</p>
          {estorno>0 && <label className="rom-checkbox"><input type="checkbox" required checked={confirmado} onChange={e=>setConfirmado(e.target.checked)}/>Confirmo o estorno externo ao cliente.</label>}</div>
      </fieldset>
      {erro && <p role="alert" className="rom-error">{erro}</p>}
      <footer><button type="button" disabled={salvando} onClick={onClose}>Cancelar</button><button className="rom-primary" disabled={salvando || !devolvidos || !itens.length}>{salvando?'Salvando…':'Confirmar devolução'}</button></footer>
    </form>
  </dialog>
}
