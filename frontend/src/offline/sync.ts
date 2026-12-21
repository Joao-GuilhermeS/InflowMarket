import { supabase } from '../lib/supabase'
import {
  concluirReserva, reservarVenda, type OfflineScope, type VendaLocal,
} from './database'

export const filaAlterada = 'inflowmarket-fila-alterada'

export function atrasoTentativa(attempts: number): number {
  return Math.min(300_000, 5_000 * 2 ** Math.min(Math.max(attempts - 1, 0), 6))
}

export function classificarFalha(status: number): 'temporary' | 'conflict' {
  return status === 0 || status === 401 || status === 403 || status === 408 ||
    status === 429 || status >= 500 ? 'temporary' : 'conflict'
}

export function terminalAtual(): string {
  const key = 'inflowmarket-terminal-id'
  let id = localStorage.getItem(key)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(key, id)
  }
  return id
}

async function enviar(sale: VendaLocal) {
  return await supabase.rpc('registrar_venda_offline', {
    ...sale.payload,
    p_terminal_id: sale.terminalId,
    p_ocorrida_em: sale.occurredAt,
    p_operador_id: sale.userId,
  }).abortSignal(AbortSignal.timeout(20_000))
}

export async function sincronizarFila(scope: OfflineScope, authUserId: string): Promise<void> {
  if (!navigator.onLine) return
  const { data: { session } } = await supabase.auth.getSession()
  if (session?.user.id !== authUserId) return
  for (;;) {
    const token = crypto.randomUUID()
    const sale = await reservarVenda(scope, token)
    if (!sale) return
    try {
      const { data, error, status } = await enviar(sale)
      if (!error && typeof data === 'string') {
        await concluirReserva(sale.id, token, {
          status: 'synced', serverId: data, confirmedAt: new Date().toISOString(),
        })
      } else {
        const message = error?.message ?? 'Resposta inválida do servidor.'
        if (classificarFalha(status) === 'temporary' || !error) {
          await concluirReserva(sale.id, token, {
            status: 'pending', error: message, nextAttemptAt: Date.now() + atrasoTentativa(sale.attempts),
          })
          window.dispatchEvent(new Event(filaAlterada))
          return
        }
        await concluirReserva(sale.id, token, { status: 'conflict', error: message })
      }
    } catch (error) {
      await concluirReserva(sale.id, token, {
        status: 'pending', error: error instanceof Error ? error.message : 'Falha de comunicação.',
        nextAttemptAt: Date.now() + atrasoTentativa(sale.attempts),
      })
      window.dispatchEvent(new Event(filaAlterada))
      return
    }
    window.dispatchEvent(new Event(filaAlterada))
  }
}
