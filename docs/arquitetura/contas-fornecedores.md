# Contas de fornecedores

Na tela de fornecedores, **Débitos** mostra pedidos finalizados, valores lançados e saldo. O histórico de entradas e a ação de cada fornecedor também abrem essa consulta. Ao finalizar uma entrada, o sistema abre seu pedido já contabilizado.

## Regras

- A entrada finalizada representa o pedido e seu valor total. Entradas abertas e canceladas ficam fora da consulta.
- Cada lançamento pertence a uma entrada e registra data, tipo, valor, observação e usuário.
- Dinheiro, PIX, frete, transferência, boleto e outros tipos reduzem o saldo. Frete segue o exemplo fornecido, em que o valor aparece entre os abatimentos.
- Saldo é o total da entrada menos os lançamentos não estornados. O sistema impede valores acima do saldo e datas anteriores à entrada ou posteriores a hoje, no horário de São Paulo.
- Estornos preservam o lançamento original, o motivo, o usuário e o horário. A chave de registro evita duplicação em uma tentativa repetida.
- A finalização existente atualiza estoque e total em uma transação. A consulta passa a incluir a entrada finalizada imediatamente, inclusive entradas históricas. A abertura de um rascunho não gera débito.

## Dados e segurança

A migração `20261221221209_controle_pagamentos_fornecedores.sql` cria a tabela de lançamentos, a consulta de saldos e as funções de registro e estorno. A gravação bloqueia a entrada durante a validação do saldo. Gerentes e desenvolvedores autorizados acessam os dados conforme a loja. A consulta paginada calcula os indicadores no banco.

Os indicadores consideram todos os pedidos finalizados do fornecedor selecionado, independentemente da busca e do filtro de situação. Sem fornecedor selecionado, consideram todas as lojas acessíveis ao usuário.

Para o futuro dashboard de lucro, os custos dos itens e os valores dos pedidos permanecem disponíveis na entrada. Os pagamentos representam a liquidação do débito e não devem ser somados novamente ao custo da mercadoria. O tratamento contábil de fretes e demais despesas deverá ser definido ao implementar os indicadores de lucro.

## Verificação

- Aplicar a migração no ambiente Supabase antes de publicar a interface.
- `supabase/tests/contas_fornecedores.sql` valida a finalização, o exemplo de R$ 92.000 com R$ 55.100 lançados e R$ 36.900 de saldo, o estorno, a repetição e a separação de acesso por loja e perfil. Os dados de teste são revertidos.
- `frontend/tests/contas-fornecedores.browser.js` verifica pagamento, estorno e apresentação mobile com API simulada.
