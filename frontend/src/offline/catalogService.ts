import { supabase } from '../lib/supabase'
import { lerCatalogo, salvarCatalogo, type CatalogoPDV, type LojaLocal } from './catalog'
import type { OfflineScope } from './database'
import type { Cliente } from '../services/ClienteService'
import type { Produto } from '../services/ProdutoService'
import type { Vendedor } from '../services/VendaService'
import { listarContasPix } from '../services/PixContaService'

class FalhaCatalogo extends Error {
  temporaria: boolean
  constructor(message: string, temporaria: boolean) {
    super(message)
    this.temporaria = temporaria
  }
}

function validarResposta<T>(result: { data: T | null; error: { message: string } | null; status: number }): T {
  if (result.error || result.data === null) {
    throw new FalhaCatalogo(
      result.error?.message ?? 'Resposta vazia do servidor.',
      result.status === 0 || result.status >= 500,
    )
  }
  return result.data
}

async function paginar<T>(buscar: (inicio: number, fim: number, signal: AbortSignal) =>
  PromiseLike<{ data: T[] | null; error: { message: string } | null; status: number }>): Promise<T[]> {
  const rows: T[] = []
  const tamanho = 500
  for (let inicio = 0; ; inicio += tamanho) {
    const pagina = validarResposta(await buscar(inicio, inicio + tamanho - 1, AbortSignal.timeout(15000)))
    rows.push(...pagina)
    if (pagina.length < tamanho) return rows
  }
}

async function baixarCatalogo(scope: OfflineScope): Promise<CatalogoPDV> {
  const [clientes, produtos, vendedores, lojaResult, contasPix] = await Promise.all([
    paginar<Cliente>((inicio, fim, signal) => supabase.from('cliente').select('*')
      .eq('tenant_id', scope.tenantId).eq('ativo', true).order('id').range(inicio, fim).abortSignal(signal)),
    paginar<Produto>((inicio, fim, signal) => supabase.from('produto').select('*')
      .eq('tenant_id', scope.tenantId).eq('ativo', true).order('id').range(inicio, fim).abortSignal(signal)),
    paginar<Vendedor>((inicio, fim, signal) => supabase.from('usuario').select('id,nome')
      .eq('tenant_id', scope.tenantId).eq('ativo', true).order('id').range(inicio, fim).abortSignal(signal)),
    supabase.from('tenant').select('id,nome,logo,logo_url,pix_key,pix_receiver_name,pix_city,documento,telefone,endereco,politica_estoque')
      .eq('id', scope.tenantId).abortSignal(AbortSignal.timeout(15000)).single(),
    listarContasPix(scope.tenantId),
  ])
  const loja = { ...validarResposta(lojaResult), contas_pix: contasPix } as LojaLocal
  return { clientes, produtos, vendedores, loja, updatedAt: new Date().toISOString() }
}

export async function carregarCatalogoPDV(scope: OfflineScope): Promise<{
  catalogo: CatalogoPDV
  origem: 'servidor' | 'local'
  cacheGravado: boolean
}> {
  if (!navigator.onLine) {
    const catalogo = await lerCatalogo(scope)
    if (!catalogo) throw new Error('Sem conexão e sem catálogo local completo para este usuário e loja.')
    return { catalogo, origem: 'local', cacheGravado: true }
  }
  try {
    const catalogo = await baixarCatalogo(scope)
    let cacheGravado = false
    try {
      await salvarCatalogo(scope, catalogo)
      cacheGravado = true
      if (navigator.storage?.persist) {
        void navigator.storage.persist().catch(() => false)
      }
    } catch (error) {
      console.error('Não foi possível gravar o catálogo local.', error)
    }
    return { catalogo, origem: 'servidor', cacheGravado }
  } catch (error) {
    if (!(error instanceof FalhaCatalogo && error.temporaria)) throw error
    const catalogo = await lerCatalogo(scope)
    if (!catalogo) throw new Error('Sem conexão e sem catálogo local completo para este usuário e loja.')
    return { catalogo, origem: 'local', cacheGravado: true }
  }
}
