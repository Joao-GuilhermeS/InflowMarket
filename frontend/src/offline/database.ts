import Dexie, { type Table } from 'dexie'
import type { ItemCarrinho } from '../hooks/useCarrinho'

export interface OfflineScope {
  tenantId: string
  userId: string
}

// Exact RPC arguments are retained across retries.
export interface VendaLocalPayload {
  p_tenant_id: string
  p_cliente_id: string
  p_vendedor_id: string
  p_tipo: 'AVISTA' | 'PRAZO'
  p_forma: 'DINHEIRO' | 'CARTAO' | 'PIX' | null
  p_prazo: number | null
  p_chave: string
  p_pix_conta_id?: string | null
  p_pagamentos?: { forma: 'DINHEIRO' | 'CARTAO' | 'PIX'; valor: number }[]
  p_itens: { produto_id: string; quantidade: number; preco: number }[]
}

export type QueueStatus = 'pending' | 'syncing' | 'synced' | 'conflict'

export interface VendaLocal extends OfflineScope {
  id: string
  terminalId: string
  occurredAt: string
  payload: VendaLocalPayload
  // Display data captured at sale time for a provisional receipt.
  receipt: Record<string, unknown>
  status: QueueStatus
  attempts: number
  nextAttemptAt: number
  leaseToken?: string
  leaseUntil?: number
  serverId?: string
  confirmedAt?: string
  lastError?: string
}

export interface CatalogSnapshot extends OfflineScope {
  kind: 'produtos' | 'clientes' | 'vendedores' | 'loja'
  updatedAt: string
  records: unknown[]
}

export interface RascunhoPDV extends OfflineScope {
  id: string
  itens: ItemCarrinho[]
  clienteId: string
  vendedorId: string
  tipoVenda: 'AVISTA' | 'PRAZO'
  formaPagamento: 'DINHEIRO' | 'CARTAO' | 'PIX'
  pixContaId?: string
  pagamentoComposto?: boolean
  formasPagamentoCompostas?: ('DINHEIRO' | 'CARTAO' | 'PIX')[]
  valoresPagamentoCompostos?: Record<'DINHEIRO' | 'CARTAO' | 'PIX', string>
  prazoDias: number
  updatedAt: string
}

export interface DashboardSnapshot {
  scope: string
  updatedAt: string
  dados: import('../features/dashboard/calculations').DashboardExecutivo
}

export class OfflineDatabase extends Dexie {
  dashboards!: Table<DashboardSnapshot, string>
  vendas!: Table<VendaLocal, string>
  catalogs!: Table<CatalogSnapshot, [string, string, string]>
  drafts!: Table<RascunhoPDV, [string, string]>

  constructor(name = 'inflowmarket-offline') {
    super(name)
    this.version(1).stores({
      vendas: 'id, [tenantId+userId], [tenantId+userId+status]',
      catalogs: '[tenantId+userId+kind], [tenantId+userId]',
    })
    this.version(2).stores({ drafts: '[tenantId+userId]' })
    this.version(3).stores({ dashboards: 'scope' })
  }
}

export const offlineDb = new OfflineDatabase()

export type NovaVendaLocal = Pick<VendaLocal,
  'id' | 'tenantId' | 'userId' | 'terminalId' | 'occurredAt' | 'payload' | 'receipt'>

export async function enfileirarVenda(input: NovaVendaLocal, db = offlineDb): Promise<VendaLocal> {
  if (!input.id || input.id !== input.payload.p_chave ||
      !input.userId || !input.terminalId || input.tenantId !== input.payload.p_tenant_id) {
    throw new Error('Identificação da venda local inválida.')
  }
  const snapshot = structuredClone(input)
  return db.transaction('rw', db.vendas, db.drafts, async () => {
    const existing = await db.vendas.get(snapshot.id)
    if (existing) {
      if (existing.tenantId !== snapshot.tenantId || existing.userId !== snapshot.userId ||
          existing.terminalId !== snapshot.terminalId || existing.occurredAt !== snapshot.occurredAt ||
          JSON.stringify(existing.payload) !== JSON.stringify(snapshot.payload) ||
          JSON.stringify(existing.receipt) !== JSON.stringify(snapshot.receipt)) {
        throw new Error('A chave já pertence a outra operação.')
      }
      await db.drafts.delete([snapshot.tenantId, snapshot.userId])
      return existing
    }
    const sale: VendaLocal = { ...snapshot, status: 'pending', attempts: 0, nextAttemptAt: 0 }
    await db.vendas.add(sale)
    await db.drafts.delete([snapshot.tenantId, snapshot.userId])
    return sale
  })
}

export function lerRascunho(scope: OfflineScope, db = offlineDb) {
  return db.drafts.get([scope.tenantId, scope.userId])
}

export function salvarRascunho(draft: RascunhoPDV, db = offlineDb) {
  return db.drafts.put(structuredClone(draft))
}

export async function tentarVendaNovamente(scope: OfflineScope, id: string, db = offlineDb): Promise<boolean> {
  return db.transaction('rw', db.vendas, async () => {
    const sale = await db.vendas.get(id)
    if (!sale || sale.tenantId !== scope.tenantId || sale.userId !== scope.userId ||
        !['pending', 'conflict'].includes(sale.status)) return false
    await db.vendas.put({ ...sale, status: 'pending', nextAttemptAt: 0, lastError: undefined })
    return true
  })
}

export function listarVendasLocais(scope: OfflineScope, db = offlineDb): Promise<VendaLocal[]> {
  return db.vendas.where('[tenantId+userId]').equals([scope.tenantId, scope.userId]).toArray()
}

// The lease is acquired in one IndexedDB transaction across browser tabs.
export async function reservarVenda(
  scope: OfflineScope, token: string, now = Date.now(), leaseMs = 60_000, db = offlineDb,
): Promise<VendaLocal | undefined> {
  if (!token || leaseMs <= 0) throw new Error('Reserva inválida.')
  return db.transaction('rw', db.vendas, async () => {
    const sales = await listarVendasLocais(scope, db)
    const sale = sales
      .filter(v => (v.status === 'pending' && v.nextAttemptAt <= now) ||
        (v.status === 'syncing' && (v.leaseUntil ?? 0) <= now))
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id))[0]
    if (!sale) return undefined
    const reserved: VendaLocal = {
      ...sale, status: 'syncing', attempts: sale.attempts + 1,
      leaseToken: token, leaseUntil: now + leaseMs,
    }
    await db.vendas.put(reserved)
    return reserved
  })
}

export async function reservarConciliacao(
  scope: OfflineScope, id: string, token: string, db = offlineDb,
): Promise<VendaLocal | undefined> {
  if (!token) throw new Error('Reserva inválida.')
  return db.transaction('rw', db.vendas, async () => {
    const sale = await db.vendas.get(id)
    if (!sale || sale.tenantId !== scope.tenantId || sale.userId !== scope.userId ||
        sale.status !== 'conflict' || !sale.lastError?.startsWith('Estoque insuficiente')) return undefined
    const reserved: VendaLocal = {
      ...sale, status: 'syncing', leaseToken: token, leaseUntil: Date.now() + 60_000,
    }
    await db.vendas.put(reserved)
    return reserved
  })
}

export type ResultadoReserva =
  | { status: 'synced'; serverId: string; confirmedAt: string }
  | { status: 'pending'; nextAttemptAt: number; error: string }
  | { status: 'conflict'; error: string }

export async function concluirReserva(
  id: string, token: string, result: ResultadoReserva, db = offlineDb,
): Promise<boolean> {
  return db.transaction('rw', db.vendas, async () => {
    const sale = await db.vendas.get(id)
    if (!sale || sale.status !== 'syncing' || sale.leaseToken !== token) return false
    const { leaseToken: _token, leaseUntil: _until, lastError: _error, ...rest } = sale
    if (result.status === 'synced') {
      await db.vendas.put({ ...rest, status: 'synced', serverId: result.serverId, confirmedAt: result.confirmedAt })
    } else if (result.status === 'pending') {
      await db.vendas.put({ ...rest, status: 'pending', nextAttemptAt: result.nextAttemptAt, lastError: result.error })
    } else {
      await db.vendas.put({ ...rest, status: 'conflict', lastError: result.error })
    }
    return true
  })
}
