import { Package } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { DashboardExecutivo } from './calculations'
export function DashboardInventoryPanel({ estoque }: { estoque: DashboardExecutivo['estoque'] }) {
  return <section className="dx-card"><h2><Package size={19}/> Saúde do estoque</h2><p>Posição atual</p>
    <dl className="dx-list"><div><dt>Produtos ativos</dt><dd>{estoque.ativos}</dd></div><div><dt>Sem estoque</dt><dd>{estoque.zerados}</dd></div><div><dt>Com estoque disponível</dt><dd>{estoque.ativos-estoque.zerados}</dd></div></dl>
    <Link to="/produtos">Ver produtos →</Link></section>
}
