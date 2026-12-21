// Altera somente o build local ignorado pelo Git para simular uma atualização.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

if (process.argv[2] !== '--confirmar-dist-local') throw new Error('Informe --confirmar-dist-local.')
const root = new URL('../frontend/dist/', import.meta.url)
const indexPath = new URL('index.html', root)
const swPath = new URL('sw.js', root)
const index = readFileSync(indexPath, 'utf8')
const sw = readFileSync(swPath, 'utf8')
const pattern = /url:"index.html",revision:"[^"]+"/g
if (index.includes('inflow-simulation-update') || !pattern.test(sw)) {
  throw new Error('Recrie o build local antes de simular a atualização.')
}
const updated = index + '\n<!-- inflow-simulation-update -->\n'
const hash = createHash('md5').update(updated).digest('hex')
writeFileSync(indexPath, updated)
writeFileSync(swPath, sw.replace(pattern, 'url:"index.html",revision:"' + hash + '"'))
