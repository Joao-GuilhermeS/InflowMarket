import { offlineDb, type CatalogSnapshot, type OfflineDatabase, type OfflineScope } from './database.ts'
import type { Cliente } from '../services/ClienteService'
import type { Produto } from '../services/ProdutoService'
import type { Vendedor } from '../services/VendaService'
import type { ContaPix } from '../services/PixContaService'

export interface LojaLocal {
  id: string
  nome: string
  logo_url?: string | null
  pix_key?: string | null
  pix_receiver_name?: string | null
  pix_city?: string | null
  contas_pix?: ContaPix[]
  logo: string | null
  documento: string | null
  telefone: string | null
  endereco: string | null
  politica_estoque?: 'PERMITIR' | 'BLOQUEAR'
}

export interface CatalogoPDV {
  clientes: Cliente[]
  produtos: Produto[]
  vendedores: Vendedor[]
  loja: LojaLocal
  updatedAt: string
}

const kinds = ['clientes', 'produtos', 'vendedores', 'loja'] as const
type Kind = typeof kinds[number]

export async function salvarCatalogo(
  scope: OfflineScope, catalogo: CatalogoPDV, db: OfflineDatabase = offlineDb,
): Promise<void> {
  if (catalogo.loja.id !== scope.tenantId ||
      catalogo.clientes.some(c => c.tenant_id !== scope.tenantId) ||
      catalogo.produtos.some(p => p.tenant_id !== scope.tenantId)) {
    throw new Error('O catálogo pertence a outra loja.')
  }
  const records: Record<Kind, unknown[]> = {
    clientes: catalogo.clientes, produtos: catalogo.produtos,
    vendedores: catalogo.vendedores, loja: [catalogo.loja],
  }
  const snapshots: CatalogSnapshot[] = kinds.map(kind => ({
    ...scope, kind, updatedAt: catalogo.updatedAt, records: records[kind],
  }))
  await db.transaction('rw', db.catalogs, async () => { await db.catalogs.bulkPut(snapshots) })
}

export async function lerCatalogo(
  scope: OfflineScope, db: OfflineDatabase = offlineDb,
): Promise<CatalogoPDV | undefined> {
  return db.transaction('r', db.catalogs, async () => {
    const rows = await db.catalogs.where('[tenantId+userId]').equals([scope.tenantId, scope.userId]).toArray()
    const byKind = new Map(rows.map(row => [row.kind, row]))
    if (!kinds.every(kind => byKind.has(kind))) return undefined
    const updatedAt = byKind.get('loja')!.updatedAt
    if (!kinds.every(kind => byKind.get(kind)!.updatedAt === updatedAt)) return undefined
    const loja = byKind.get('loja')!.records[0] as LojaLocal | undefined
    if (loja?.id !== scope.tenantId) return undefined
    return {
      clientes: byKind.get('clientes')!.records as Cliente[],
      produtos: byKind.get('produtos')!.records as Produto[],
      vendedores: byKind.get('vendedores')!.records as Vendedor[],
      loja, updatedAt,
    }
  })
}

export async function limparCatalogo(scope: OfflineScope, db: OfflineDatabase = offlineDb): Promise<void> {
  await db.catalogs.where('[tenantId+userId]').equals([scope.tenantId, scope.userId]).delete()
}
