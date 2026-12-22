import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'

export function DashboardDialog({ aberto, fechar, titulo, children }: { aberto: boolean; fechar: () => void; titulo: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    if (aberto && el && !el.open) el.showModal()
    if (!aberto && el?.open) el.close()
  }, [aberto])
  return <dialog ref={ref} className="dx-dialog" onCancel={fechar} onClose={fechar} onClick={e => { if (e.target === e.currentTarget) fechar() }}>
    <div className="dx-dialog-inner"><div className="dx-dialog-head"><h2>{titulo}</h2><button type="button" onClick={fechar} aria-label="Fechar"><X size={20}/></button></div>{children}</div>
  </dialog>
}
