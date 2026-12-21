import type { RomaneioVenda } from '../../services/VendaService'
export const quantidade = (v: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(v)
export function codigoRomaneio(venda: RomaneioVenda) {
  const ano = new Intl.DateTimeFormat('pt-BR', { year: 'numeric', timeZone: 'America/Sao_Paulo' }).format(new Date(venda.dataVenda))
  return `ROM-${ano}-${String(venda.numeroRomaneio).padStart(4, '0')}`
}
export function saldoDevolucao(quantidadeVendida: number, devolvida: number) {
  return Math.max(0, Math.round((quantidadeVendida - devolvida) * 1000) / 1000)
}
