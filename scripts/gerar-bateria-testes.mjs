import { readFile, writeFile } from 'node:fs/promises'

const origem = new URL('../docs/testes/bateria-testes-de-uso.md', import.meta.url)
const destino = new URL('../docs/testes/bateria-testes-de-uso.csv', import.meta.url)
const texto = await readFile(origem, 'utf8')
let secao = ''
const linhas = [['Área', 'ID', 'Prioridade', 'Procedimento', 'Resultado esperado', 'Resultado', 'Executor', 'Data', 'Evidência ou defeito']]
for (const linha of texto.split(/\r?\n/)) {
  if (/^## \d+\./.test(linha)) secao = linha.replace(/^## \d+\.\s*/, '')
  const caso = linha.match(/^\| ([A-Z]\d{2}) \| (P[012]) \| (.*?) \| (.*?) \|$/)
  if (caso) linhas.push([secao, caso[1], caso[2], caso[3], caso[4], 'Não executado', '', '', ''])
}
const csv = linhas.map(linha => linha.map(valor => '"' + valor.replaceAll('"', '""') + '"').join(';')).join('\r\n')
await writeFile(destino, '\uFEFF' + csv + '\r\n', 'utf8')
console.log(`${linhas.length - 1} casos exportados.`)
