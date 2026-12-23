import { supabase } from '../lib/supabase'

export interface ContaPix {
  id: string
  tenant_id: string
  nome: string
  pix_key: string
  pix_receiver_name: string
  pix_city: string
  ativo: boolean
  criada_em: string
}

const campos = 'id,tenant_id,nome,pix_key,pix_receiver_name,pix_city,ativo,criada_em'

export async function listarContasPix(tenantId: string, apenasAtivas = true): Promise<ContaPix[]> {
  let consulta = supabase.from('tenant_pix_conta').select(campos)
    .eq('tenant_id', tenantId).order('criada_em').order('id')
  if (apenasAtivas) consulta = consulta.eq('ativo', true)
  const { data, error } = await consulta
  if (error) throw new Error(`Não foi possível carregar as contas Pix: ${error.message}`)
  return data ?? []
}

export async function salvarContaPix(
  tenantId: string,
  conta: Pick<ContaPix, 'nome' | 'pix_key' | 'pix_receiver_name' | 'pix_city'>,
  id?: string,
): Promise<ContaPix> {
  const valores = {
    nome: conta.nome.trim(),
    pix_key: conta.pix_key.trim(),
    pix_receiver_name: conta.pix_receiver_name.trim(),
    pix_city: conta.pix_city.trim(),
  }
  const consulta = id
    ? supabase.from('tenant_pix_conta').update(valores).eq('tenant_id', tenantId).eq('id', id)
    : supabase.from('tenant_pix_conta').insert({ ...valores, tenant_id: tenantId })
  const { data, error } = await consulta.select(campos).single()
  if (error) throw new Error(`Não foi possível salvar a conta Pix: ${error.message}`)
  return data
}

export async function alterarStatusContaPix(tenantId: string, id: string, ativo: boolean): Promise<void> {
  const { data, error } = await supabase.from('tenant_pix_conta').update({ ativo })
    .eq('tenant_id', tenantId).eq('id', id).select('id').single()
  if (error) throw new Error(`Não foi possível atualizar a conta Pix: ${error.message}`)
  if (!data) throw new Error('Conta Pix não encontrada para esta loja.')
}
