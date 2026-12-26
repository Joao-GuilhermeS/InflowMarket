import { useEffect, useMemo, useRef, useState } from 'react'
import {
  enfileirarVenda, lerRascunho, salvarRascunho,
  type OfflineScope, type RascunhoPDV, type VendaLocalPayload,
} from './database'
import { terminalAtual } from './sync'

type Campos = Pick<RascunhoPDV,
  | 'itens'
  | 'clienteId'
  | 'vendedorId'
  | 'tipoVenda'
  | 'formaPagamento'
  | 'pixContaId'
  | 'pagamentoComposto'
  | 'formasPagamentoCompostas'
  | 'valoresPagamentoCompostos'
  | 'prazoDias'
>

export function useRascunhoPDV(
  scope: OfflineScope | undefined, campos: Campos, restaurar: (draft: RascunhoPDV) => void,
) {
  const tenantId = scope?.tenantId
  const userId = scope?.userId
  const identidade = useMemo(() => tenantId && userId ? { tenantId, userId } : undefined, [tenantId, userId])
  const [estado, setEstado] = useState<{ scope?: OfflineScope; pronto: boolean; erro: string }>({ pronto: false, erro: '' })
  const id = useRef('')
  const encerrado = useRef(false)
  const writes = useRef<Promise<unknown>>(Promise.resolve())
  const restoreRef = useRef(restaurar)
  useEffect(() => { restoreRef.current = restaurar }, [restaurar])
  const {
    itens, clienteId, vendedorId, tipoVenda, formaPagamento, pixContaId,
    pagamentoComposto, formasPagamentoCompostas, valoresPagamentoCompostos, prazoDias,
  } = campos
  const pronto = Boolean(identidade && estado.scope === identidade && estado.pronto)

  useEffect(() => {
    let active = true
    let release: (() => void) | undefined
    if (identidade) {
      const atual = identidade
      async function abrir() {
        await Promise.resolve()
        if (!active) return
        if (!navigator.locks) {
          setEstado({ scope: atual, pronto: false, erro: 'Este navegador não oferece a proteção necessária para abrir o caixa local.' })
          return
        }
        await navigator.locks.request(`inflow-pdv:${atual.tenantId}:${atual.userId}`, { ifAvailable: true }, async lock => {
          if (!active) return
          if (!lock) {
            setEstado({ scope: atual, pronto: false, erro: 'Este caixa já está aberto em outra aba deste navegador.' })
            return
          }
          const draft = await lerRascunho(atual)
          if (!active) return
          id.current = draft?.id ?? crypto.randomUUID()
          encerrado.current = false
          if (draft) restoreRef.current(draft)
          setEstado({ scope: atual, pronto: true, erro: '' })
          await new Promise<void>(resolve => { release = resolve })
        })
      }
      void abrir().catch(() => {
        if (active) setEstado({ scope: atual, pronto: false, erro: 'Não foi possível abrir o armazenamento local. Verifique o espaço do navegador.' })
      })
    }
    return () => {
      active = false
      const pendentes = writes.current
      void pendentes.finally(() => release?.()).catch(() => undefined)
    }
  }, [identidade])

  useEffect(() => {
    if (!tenantId || !userId || !pronto || encerrado.current) return
    const draft: RascunhoPDV = {
      tenantId, userId, id: id.current, itens, clienteId, vendedorId, tipoVenda,
      formaPagamento, pixContaId, pagamentoComposto, formasPagamentoCompostas,
      valoresPagamentoCompostos, prazoDias, updatedAt: new Date().toISOString(),
    }
    writes.current = writes.current.catch(() => undefined).then(() => salvarRascunho(draft))
      .then(() => setEstado(e => e.scope === identidade && e.erro ? { ...e, erro: '' } : e))
      .catch(() => setEstado(e => e.scope === identidade ? { ...e, erro: 'Falha ao salvar o carrinho neste dispositivo.' } : e))
  }, [
    tenantId, userId, identidade, pronto, itens, clienteId, vendedorId, tipoVenda,
    formaPagamento, pixContaId, pagamentoComposto, formasPagamentoCompostas,
    valoresPagamentoCompostos, prazoDias,
  ])

  async function enfileirar(payload: VendaLocalPayload, receipt: Record<string, unknown>) {
    if (!tenantId || !userId || !pronto) throw new Error('Armazenamento local indisponível.')
    encerrado.current = true
    try {
      await writes.current
      return await enfileirarVenda({
        id: id.current, tenantId, userId, terminalId: terminalAtual(),
        occurredAt: new Date().toISOString(), payload: { ...payload, p_chave: id.current }, receipt,
      })
    } catch (error) {
      encerrado.current = false
      throw error
    }
  }

  function novaVenda() {
    id.current = crypto.randomUUID()
    encerrado.current = false
  }

  return { pronto, erro: estado.scope === identidade ? estado.erro : '', enfileirar, novaVenda }
}
