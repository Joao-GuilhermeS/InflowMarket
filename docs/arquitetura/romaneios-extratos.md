# Romaneio e extratos

## Romaneio

A rota `/vendas/:id/romaneio` apresenta os dados da venda e seus produtos para consulta, impressão A5 e compartilhamento. O QR Code aponta para a rota autenticada.

O acompanhamento de entregas foi removido. A migração `20261222100000_remove_acompanhamento_entregas.sql` desativa as RPCs anteriores e revoga o acesso da API aos eventos antigos. Os registros existentes são mantidos para auditoria administrativa.

### Devoluções

Gerentes e desenvolvedores podem registrar devoluções comerciais independentes do romaneio. A operação valida quantidades, repõe estoque, abate a dívida e registra a movimentação em uma transação protegida por chave de repetição.

Quando o valor supera a dívida, o formulário exige confirmação do estorno externo. O sistema registra a confirmação e não transfere dinheiro. A RPC `registrar_devolucao_venda` valida o perfil e a loja.

## Extrato

`StatementPanel.tsx` concentra período, atalhos (Hoje, Últimos 7 dias, Mês atual, Todo o histórico e Personalizado), busca, tipo de transação e ordenação. `TransactionList.tsx` agrupa por dia e usa tabela em desktop e details/summary expansível no celular.

`statement.ts` calcula abertura, créditos, débitos e saldo remanescente antes da busca e do filtro por tipo. Esses filtros reduzem apenas a listagem; cada linha conserva o saldo real, incluindo eventos ocultos. Os indicadores representam todo o período e a interface informa essa regra.

O extrato representa dívida do cliente: compras aumentam o saldo devedor, pagamentos e abatimentos o reduzem. Na apresentação, créditos são positivos/teal e débitos negativos/Ocean; o cálculo interno mantém o sinal da variação da dívida. Eventos são ordenados pelo instante real, respeitando fusos diferentes.

O CSV usa UTF-8 com BOM, delimitador `;`, números com vírgula decimal, colunas separadas de crédito/débito e proteção contra fórmulas. O PDF é produzido pelo diálogo de impressão do navegador, com opção Salvar como PDF. A exportação de planilha disponível é CSV, sem geração de XLSX.

## Impressão A5

O documento usa a página A5 retrato com margens de 8 mm. A impressão inclui os dados da venda e todos os produtos, com quantidade e valores. Os controles da interface ficam ocultos.

## Verificação

Execute os testes de documentos e o teste SQL de devoluções após aplicar a migração. Os testes SQL revertem os dados de validação.
