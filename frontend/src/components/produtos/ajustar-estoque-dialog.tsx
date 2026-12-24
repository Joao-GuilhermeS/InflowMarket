import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { DirecaoAjusteEstoque, Produto } from '../../services/ProdutoService'

interface AjustarEstoqueDialogProps {
  erro: string
  produto: Produto
  salvando: boolean
  onClose: () => void
  onSubmit: (dados: {
    quantidade: number
    direcao: DirecaoAjusteEstoque
    motivo: string
  }) => Promise<void>
}

function formatarQuantidade(valor: number): string {
  return valor.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
}

export function AjustarEstoqueDialog({
  erro,
  produto,
  salvando,
  onClose,
  onSubmit,
}: AjustarEstoqueDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [quantidade, setQuantidade] = useState('')
  const [direcao, setDirecao] = useState<DirecaoAjusteEstoque>('BAIXA')
  const [motivo, setMotivo] = useState('')
  const saldoAtual = Number(produto.quantidade_estoque)
  const quantidadeNumerica = Number(quantidade)
  const quantidadeValida = Number.isFinite(quantidadeNumerica) && quantidadeNumerica > 0
  const excedeSaldo = direcao === 'BAIXA' && quantidadeNumerica > saldoAtual
  const saldoPrevisto = direcao === 'BAIXA'
    ? saldoAtual - quantidadeNumerica
    : saldoAtual + quantidadeNumerica

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()

    return () => {
      if (dialog?.open) dialog.close()
    }
  }, [])

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!quantidadeValida || excedeSaldo) return
    await onSubmit({ quantidade: quantidadeNumerica, direcao, motivo: motivo.trim() })
  }

  return (
    <dialog
      className="fixed inset-0 m-0 grid h-dvh max-h-none w-full max-w-none place-items-center bg-transparent p-4 backdrop:bg-slate-950/45"
      onClick={(event) => {
        if (event.target === event.currentTarget && !salvando) onClose()
      }}
      onCancel={(event) => {
        event.preventDefault()
        if (!salvando) onClose()
      }}
      ref={dialogRef}
    >
      <section
        aria-labelledby="ajuste-estoque-title"
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-border bg-card p-6 text-card-foreground shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="ajuste-estoque-title" className="text-lg font-semibold">
              Ajustar estoque
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {produto.nome} · saldo atual {formatarQuantidade(saldoAtual)} {produto.unidade}
            </p>
          </div>
          <button
            aria-label="Fechar ajuste de estoque"
            className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            disabled={salvando}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>

        <form className="mt-6 flex flex-col gap-5" onSubmit={handleSubmit}>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Tipo de ajuste
            <select
              className="h-10 rounded-lg border border-input bg-background px-3 font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onChange={(event) => setDirecao(event.currentTarget.value as DirecaoAjusteEstoque)}
              value={direcao}
            >
              <option value="BAIXA">Saída — reduzir o saldo</option>
              <option value="ACRESCIMO">Entrada — aumentar o saldo</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Quantidade ({produto.unidade})
            <input
              autoFocus
              className="h-10 rounded-lg border border-input bg-background px-3 font-normal tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
              max={direcao === 'BAIXA' ? saldoAtual : undefined}
              min="0.001"
              onChange={(event) => setQuantidade(event.currentTarget.value)}
              required
              step="0.001"
              type="number"
              value={quantidade}
            />
          </label>

          <p aria-live="polite" className="rounded-lg bg-muted px-3 py-2 text-sm">
            Saldo após o ajuste:{' '}
            <span className="font-semibold tabular-nums">
              {quantidadeValida && !excedeSaldo
                ? formatarQuantidade(saldoPrevisto)
                : formatarQuantidade(saldoAtual)}{' '}
              {produto.unidade}
            </span>
          </p>

          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Motivo para auditoria
            <textarea
              className="min-h-24 resize-y rounded-lg border border-input bg-background px-3 py-2 font-normal outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              maxLength={2000}
              minLength={3}
              onChange={(event) => setMotivo(event.currentTarget.value)}
              placeholder="Ex.: contagem física"
              required
              value={motivo}
            />
          </label>

          {excedeSaldo && (
            <p className="text-sm text-destructive" role="alert">
              A quantidade não pode exceder o saldo disponível.
            </p>
          )}
          {erro && (
            <p
              className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
              role="alert"
            >
              {erro}
            </p>
          )}

          <div className="flex flex-col-reverse justify-end gap-2 border-t border-border pt-4 sm:flex-row">
            <button
              className="min-h-10 rounded-lg border border-border px-4 text-sm font-medium hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
              disabled={salvando}
              onClick={onClose}
              type="button"
            >
              Cancelar
            </button>
            <button
              className="min-h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={salvando || !quantidadeValida || excedeSaldo || motivo.trim().length < 3}
              type="submit"
            >
              {salvando ? 'Registrando...' : 'Registrar ajuste'}
            </button>
          </div>
        </form>
      </section>
    </dialog>
  )
}
