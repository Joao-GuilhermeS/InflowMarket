import { useEffect, useRef, useState } from 'react'
import {
  enfileirarVenda, lerRascunho, salvarRascunho,
  type OfflineScope, type RascunhoPDV, type VendaLocalPayload,
} from './database'
import { terminalAtual } from './sync'

type Campos = Pick<RascunhoPDV,
  'itens' | 'clienteId' | 'vendedorId' | 'tipoVenda' | 'formaPagamento' | 'prazoDias'>

export function useRascunhoPDV(
  scope: OfflineScope | undefined, campos: Campos, restaurar: (draft: RascunhoPDV) => void,
) {
  const key = scope ? `${scope.tenantId}:${scope.userId}` : ''
  const [readyKey, setReadyKey] = useState('')
  const [erro, setErro] = useState('')
  const id = useRef('')
  const encerrado = useRef(false)
  const writes = useRef<Promise<unknown>>(Promise.resolve())
  const restoreRef = useRef(restaurar)
  restoreRef.current = restaurar
  const tenantId = scope?.tenantId
  const userId = scope?.userId
  const { itens, clienteId, vendedorId, tipoVenda, formaPagamento, prazoDias } = campos

  useEffect(() => {
    let active = true
    let release: (() => void) | undefined
    setReadyKey(''); setErro(''); encerrado.current = false
    id.current = crypto.randomUUID()
    if (tenantId && userId) {
      if (!navigator.locks) {
        setErro('Este navegador não oferece a proteção necessária para abrir o caixa local.')
        return
      }
      void navigator.locks.request(`inflow-pdv:${tenantId}:${userId}`, { ifAvailable: true }, async lock => {
        if (!active) return
        if (!lock) {
          setErro('Este caixa já está aberto em outra aba deste navegador.')
          return
        }
        const draft = await lerRascunho({ tenantId, userId })
        if (!active) return
        if (draft) { id.current = draft.id; restoreRef.current(draft) }
        setReadyKey(`${tenantId}:${userId}`)
        await new Promise<void>(resolve => { release = resolve })
      }).catch(() => {
        if (active) setErro('Não foi possível abrir o armazenamento local. Verifique o espaço do navegador.')
      })
    }
    return () => { active = false; void writes.current.finally(() => release?.()).catch(() => undefined) }
  }, [tenantId, userId])

  useEffect(() => {
    if (!tenantId || !userId || readyKey !== key || encerrado.current) return
    const draft: RascunhoPDV = {
      tenantId, userId, id: id.current, itens, clienteId, vendedorId, tipoVenda,
      formaPagamento, prazoDias, updatedAt: new Date().toISOString(),
    }
    writes.current = writes.current.catch(() => undefined).then(() => salvarRascunho(draft))
      .then(() => setErro('')).catch(() => setErro('Falha ao salvar o carrinho neste dispositivo.'))
  }, [tenantId, userId, key, readyKey, itens, clienteId, vendedorId, tipoVenda, formaPagamento, prazoDias])

  async function enfileirar(payload: VendaLocalPayload, receipt: Record<string, unknown>) {
    if (!tenantId || !userId || readyKey !== key) throw new Error('Armazenamento local indisponível.')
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

  return { pronto: Boolean(key && readyKey === key), erro, enfileirar, novaVenda }
}
