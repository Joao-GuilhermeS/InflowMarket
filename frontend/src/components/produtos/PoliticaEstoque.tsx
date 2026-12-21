import { useEffect, useState } from 'react'
import { buscarPoliticaEstoque, configurarPoliticaEstoque } from '../../services/EstoqueService'
import type { PoliticaEstoque as Politica } from '../../services/EstoqueService'

export function PoliticaEstoque({ tenantId }: { tenantId: string }) {
  const [politica, setPolitica] = useState<Politica | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [mensagem, setMensagem] = useState('')
  useEffect(() => {
    let ativo = true
    buscarPoliticaEstoque(tenantId).then(p => { if (ativo) setPolitica(p) })
      .catch((e: Error) => { if (ativo) setMensagem(e.message) })
    return () => { ativo = false }
  }, [tenantId])
  async function alterar(nova: Politica) {
    setSalvando(true)
    setMensagem('')
    try {
      await configurarPoliticaEstoque(tenantId, nova)
      setPolitica(nova)
      setMensagem('Política de estoque atualizada.')
    } catch (e) {
      setMensagem(e instanceof Error ? e.message : 'Não foi possível salvar a política.')
    } finally { setSalvando(false) }
  }
  return <section className="rounded-lg border border-border p-4">
    <label className="flex flex-col gap-2 text-sm font-medium">
      Vendas com estoque insuficiente
      <select className="rounded-md border border-input bg-background p-2" disabled={!politica || salvando}
        value={politica ?? ''} onChange={e => void alterar(e.target.value as Politica)}>
        <option value="" disabled>Carregando política</option>
        <option value="PERMITIR">Permitir estoque negativo</option>
        <option value="BLOQUEAR">Bloquear venda sem saldo suficiente</option>
      </select>
    </label>
    {mensagem && <p role="status" className="mt-2 text-sm text-muted-foreground">{mensagem}</p>}
  </section>
}
