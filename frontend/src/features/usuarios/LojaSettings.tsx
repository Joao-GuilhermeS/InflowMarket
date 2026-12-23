import { useState } from 'react'
import { ImagePlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import {
  alterarStatusContaPix,
  listarContasPix,
  salvarContaPix,
} from '../../services/PixContaService'
import type { ContaPix } from '../../services/PixContaService'
import { generatePixPayload } from '../../utils/pix'

type PixDraft = Pick<ContaPix, 'nome' | 'pix_key' | 'pix_receiver_name' | 'pix_city'>
const pixVazio: PixDraft = { nome: '', pix_key: '', pix_receiver_name: '', pix_city: '' }

export function LojaSettings({ tenantId }: { tenantId: string }) {
  const [open, setOpen] = useState(false)
  const [msg, setMsg] = useState('')
  const [logo, setLogo] = useState<string | null>(null)
  const [contas, setContas] = useState<ContaPix[]>([])
  const [editando, setEditando] = useState<string | null>(null)
  const [draft, setDraft] = useState<PixDraft>(pixVazio)
  const [busy, setBusy] = useState(false)

  async function load() {
    setMsg('')
    try {
      const [loja, pix] = await Promise.all([
        supabase.from('tenant').select('logo_url').eq('id', tenantId).single(),
        listarContasPix(tenantId, false),
      ])
      if (loja.error) {
        setMsg(`Não foi possível carregar as configurações: ${loja.error.message}`)
        return
      }
      setLogo(loja.data.logo_url)
      setContas(pix)
      setOpen(true)
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'Não foi possível carregar as configurações.')
    }
  }

  async function upload(file?: File) {
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2097152) {
      setMsg('Use PNG, JPEG ou WebP de até 2 MB.')
      return
    }
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
    const path = `${tenantId}/logo-${crypto.randomUUID()}.${ext}`
    setLogo(URL.createObjectURL(file))
    const { error } = await supabase.storage.from('store-assets').upload(path, file)
    if (error) {
      setMsg(error.message)
      return
    }
    setLogo(supabase.storage.from('store-assets').getPublicUrl(path).data.publicUrl)
    setMsg('Imagem enviada. Salve as configurações.')
  }

  async function saveLogo() {
    if (logo?.startsWith('blob:')) {
      setMsg('Aguarde o envio da imagem antes de salvar.')
      return
    }
    const { error } = await supabase.from('tenant').update({ logo_url: logo }).eq('id', tenantId)
    setMsg(error?.message ?? 'Logo salva. Atualize a página para aplicar a alteração.')
  }

  async function savePix(event: React.FormEvent) {
    event.preventDefault()
    try {
      generatePixPayload({
        pixKey: draft.pix_key,
        receiverName: draft.pix_receiver_name,
        city: draft.pix_city,
        amount: 0.01,
        txid: 'CONFIG',
      })
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'Revise os dados da conta Pix.')
      return
    }
    setBusy(true)
    setMsg('')
    try {
      const saved = await salvarContaPix(tenantId, draft, editando ?? undefined)
      setContas(current => editando
        ? current.map(conta => conta.id === saved.id ? saved : conta)
        : [...current, saved])
      setDraft(pixVazio)
      setEditando(null)
      setMsg('Conta Pix salva.')
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'Não foi possível salvar a conta Pix.')
    } finally {
      setBusy(false)
    }
  }

  function editar(conta: ContaPix) {
    setEditando(conta.id)
    setDraft({
      nome: conta.nome,
      pix_key: conta.pix_key,
      pix_receiver_name: conta.pix_receiver_name,
      pix_city: conta.pix_city,
    })
    setMsg('')
  }

  async function alternarStatus(conta: ContaPix) {
    setBusy(true)
    setMsg('')
    try {
      await alterarStatusContaPix(tenantId, conta.id, !conta.ativo)
      setContas(current => current.map(item => item.id === conta.id ? { ...item, ativo: !conta.ativo } : item))
      setMsg(conta.ativo ? 'Conta Pix desativada.' : 'Conta Pix ativada.')
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'Não foi possível atualizar a conta Pix.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="fin-panel grid gap-4 p-4">
      <button type="button" aria-expanded={open} onClick={() => open ? setOpen(false) : void load()}>
        Configurações da loja
      </button>
      {open && (
        <div className="grid gap-5">
          <section className="grid gap-3">
            <h2>Logo da empresa</h2>
            {logo && <img src={logo} alt="Pré-visualização da logo" className="h-16 w-32 object-contain" />}
            <label>
              <ImagePlus size={16} /> Substituir logo
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => void upload(event.target.files?.[0])} />
            </label>
            <button type="button" onClick={() => setLogo(null)}><Trash2 size={16} /> Remover logo</button>
            <button type="button" onClick={() => void saveLogo()}>Salvar logo</button>
          </section>

          <section className="grid gap-3" aria-labelledby="pix-accounts-title">
            <div>
              <h2 id="pix-accounts-title">Contas para recebimento via Pix</h2>
              <p>Cadastre as chaves disponíveis no caixa. Contas usadas em vendas não podem ser excluídas; desative-as para removê-las das opções.</p>
            </div>
            {!contas.length ? <p role="status">Nenhuma conta Pix cadastrada.</p> : (
              <ul className="grid gap-2">
                {contas.map(conta => (
                  <li key={conta.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 p-3">
                    <div>
                      <strong>{conta.nome}</strong>
                      <p>{conta.pix_key} · {conta.pix_receiver_name} · {conta.pix_city}</p>
                      <small>{conta.ativo ? 'Ativa no caixa' : 'Desativada'}</small>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" disabled={busy} onClick={() => editar(conta)} aria-label={`Editar ${conta.nome}`}>
                        <Pencil size={16} /> Editar
                      </button>
                      <button type="button" disabled={busy} onClick={() => void alternarStatus(conta)}>
                        {conta.ativo ? 'Desativar' : 'Ativar'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <form className="grid gap-3" onSubmit={event => void savePix(event)}>
              <h3>{editando ? 'Editar conta Pix' : 'Adicionar conta Pix'}</h3>
              <label>Identificação da conta<input required maxLength={80} value={draft.nome} onChange={event => setDraft({ ...draft, nome: event.target.value })} placeholder="Ex.: Conta principal — Banco A" /></label>
              <label>Chave Pix<input required maxLength={77} value={draft.pix_key} onChange={event => setDraft({ ...draft, pix_key: event.target.value })} /></label>
              <label>Nome do recebedor<input required maxLength={25} value={draft.pix_receiver_name} onChange={event => setDraft({ ...draft, pix_receiver_name: event.target.value })} /></label>
              <label>Cidade Pix<input required maxLength={15} value={draft.pix_city} onChange={event => setDraft({ ...draft, pix_city: event.target.value })} /></label>
              <div className="flex gap-2">
                <button type="submit" disabled={busy}><Plus size={16} />{busy ? 'Salvando…' : 'Salvar conta Pix'}</button>
                {editando && <button type="button" disabled={busy} onClick={() => { setEditando(null); setDraft(pixVazio) }}>Cancelar edição</button>}
              </div>
            </form>
          </section>
        </div>
      )}
      {msg && <p role="status">{msg}</p>}
    </section>
  )
}
