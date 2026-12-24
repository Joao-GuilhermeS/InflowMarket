import { useEffect, useRef, useState } from 'react'
import {
  cancelarEntradaFornecedor,
  obterPreviaCancelamentoEntrada,
  type PreviaCancelamentoEntrada,
  type ResultadoCancelamentoEntrada,
} from '../../services/EntradaService'

const moeda = (valor: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor)

const quantidade = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 })

export function CancelarEntradaDialog({ entradaId, fornecedor, onClose, onSaved }: {
  entradaId: string
  fornecedor: string
  onClose: () => void
  onSaved: (resultado: ResultadoCancelamentoEntrada) => void
}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [previa, setPrevia] = useState<PreviaCancelamentoEntrada | null>(null)
  const [motivo, setMotivo] = useState('')
  const [confirmaEstorno, setConfirmaEstorno] = useState(false)
  const [confirmaRetirada, setConfirmaRetirada] = useState(false)
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    const elemento = dialogo.current!
    elemento.showModal()
    return () => elemento.close()
  }, [])

  useEffect(() => {
    let ativo = true
    obterPreviaCancelamentoEntrada(entradaId)
      .then(resultado => { if (ativo) setPrevia(resultado) })
      .catch(error => {
        if (ativo) setErro(error instanceof Error ? error.message : 'Não foi possível consultar a entrada.')
      })
      .finally(() => { if (ativo) setCarregando(false) })
    return () => { ativo = false }
  }, [entradaId, tentativa])

  async function confirmar(evento: React.FormEvent) {
    evento.preventDefault()
    if (!previa || salvando || motivo.trim().length < 3 || !confirmaRetirada ||
        (previa.valor_pagamentos_ativos > 0 && !confirmaEstorno)) return

    setSalvando(true)
    setErro('')
    try {
      const resultado = await cancelarEntradaFornecedor(
        entradaId,
        motivo.trim(),
        confirmaEstorno,
        confirmaRetirada,
        previa.valor_pagamentos_ativos,
      )
      onSaved(resultado)
    } catch (error) {
      setErro(error instanceof Error ? error.message : 'Não foi possível cancelar a entrada.')
    } finally {
      setSalvando(false)
    }
  }

  return <dialog
    ref={dialogo}
    className="m-auto max-h-[90vh] w-[min(46rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
    aria-labelledby="cancelar-entrada-titulo"
    onCancel={evento => { evento.preventDefault(); if (!salvando) onClose() }}
  >
    <form className="flex flex-col gap-4 p-5 sm:p-6" onSubmit={confirmar}>
      <header>
        <h2 id="cancelar-entrada-titulo" className="text-lg font-semibold">Cancelar entrada</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {fornecedor} · entrada #{entradaId.slice(0, 8).toUpperCase()}
        </p>
      </header>

      <p className="rounded-lg bg-muted p-3 text-sm">
        O estoque disponível será reduzido. Se parte dos itens já foi consumida, a diferença ficará como
        reposição pendente e será indicada na próxima entrada; entradas futuras atendem essa pendência primeiro.
      </p>

      {carregando && <p role="status" className="text-sm text-muted-foreground">Consultando estoque e pagamentos…</p>}
      {previa && <>
        <section className="rounded-lg border border-border">
          <h3 className="border-b border-border px-3 py-2 text-sm font-semibold">Efeito no estoque</h3>
          <div className="divide-y divide-border">
            {previa.itens.map(item => <div key={item.produto_id} className="grid gap-1 px-3 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <span className="font-medium">{item.produto}</span>
              <span className="tabular-nums text-muted-foreground">
                Retirar {quantidade.format(item.quantidade_retirada)} {item.unidade}
                {item.quantidade_pendente > 0 &&
                  ` · reposição pendente ${quantidade.format(item.quantidade_pendente)} ${item.unidade}`}
              </span>
            </div>)}
          </div>
        </section>

        <section className="rounded-lg border border-border p-3 text-sm">
          <h3 className="font-semibold">Pagamentos ao fornecedor</h3>
          <p className="mt-1 text-muted-foreground">
            {previa.valor_pagamentos_ativos > 0
              ? `Serão marcados como estornados ${moeda(previa.valor_pagamentos_ativos)} em pagamentos ativos.`
              : 'Não há pagamentos ativos para estornar.'}
          </p>
        </section>

        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4 shrink-0 accent-primary"
            checked={confirmaRetirada}
            disabled={salvando}
            onChange={evento => setConfirmaRetirada(evento.target.checked)}
          />
          <span>Confirmo o cancelamento desta entrada e a retirada do estoque disponível.</span>
        </label>

        {previa.valor_pagamentos_ativos > 0 && <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4 shrink-0 accent-primary"
            checked={confirmaEstorno}
            disabled={salvando}
            onChange={evento => setConfirmaEstorno(evento.target.checked)}
          />
          <span>
            Confirmo que o fornecedor devolveu ou creditou {moeda(previa.valor_pagamentos_ativos)}.
            Esses pagamentos serão marcados como estornados.
          </span>
        </label>}
      </>}

      <label className="flex flex-col gap-1 text-sm font-medium">
        Motivo do cancelamento
        <textarea
          required
          minLength={3}
          maxLength={500}
          rows={3}
          className="rounded-lg border border-input bg-background p-3 font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={motivo}
          disabled={salvando}
          onChange={evento => setMotivo(evento.target.value)}
        />
      </label>

      {erro && <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
        <p>{erro}</p>
        {!previa && <button
          type="button"
          className="mt-2 rounded-md border border-destructive/30 px-3 py-1.5 font-medium hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => {
            setPrevia(null)
            setErro('')
            setCarregando(true)
            setTentativa(valor => valor + 1)
          }}
        >Tentar novamente</button>}
      </div>}

      <footer className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
        <button
          type="button"
          className="min-h-10 rounded-lg border border-border px-4 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          disabled={salvando}
          onClick={onClose}
        >Voltar</button>
        <button
          type="submit"
          className="min-h-10 rounded-lg bg-destructive px-4 text-sm font-medium text-destructive-foreground hover:bg-destructive/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          disabled={carregando || salvando || !previa || motivo.trim().length < 3 ||
            !confirmaRetirada || (previa.valor_pagamentos_ativos > 0 && !confirmaEstorno)}
        >{salvando ? 'Cancelando entrada…' : 'Confirmar cancelamento'}</button>
      </footer>
    </form>
  </dialog>
}
