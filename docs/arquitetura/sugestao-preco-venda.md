# Sugestão do último preço na venda

Ao adicionar um produto ao carrinho do PDV, o campo de preço é preenchido com o preço unitário do último pedido finalizado que contém esse produto na mesma loja, independentemente do cliente. O operador pode alterar o valor. Ao adicionar novamente um produto que já está no carrinho, somente a quantidade aumenta: o preço editado permanece.

A consulta usa `romaneio` → `venda` → `item_venda`, limitada ao produto e tenant. A existência do romaneio identifica a finalização bem-sucedida. Ordena por data de geração, número e ID do romaneio; pedidos cancelados ficam de fora. Rascunhos e falhas de finalização não possuem romaneio e não geram sugestão. O histórico já persistido é a fonte; não há preço em localStorage nem nova tabela/migração.

O valor salvo no pedido passa a ser sugerido nas próximas vendas, inclusive após recarregar ou usar outro dispositivo. Sem histórico, o campo começa em zero e exige preenchimento manual. Se a consulta falhar ou levar mais de dez segundos, o produto pode ser preenchido manualmente e a tela informa a falha. Consultas pendentes são canceladas ao sair da tela ou iniciar nova venda; limpeza/finalização aguarda a consulta em andamento.

Implementação: `VendaService.buscarUltimoPreco`, `PDV.handleAdicionarProduto` e argumento opcional `precoSugerido` de `useCarrinho.adicionarProduto`.

Validação: build e testes automatizados aprovados; `frontend/tests/last-price.browser.js` cobre sugestão inicial, edição preservada, valor salvo na próxima venda, recarga, ausência de histórico, falha de consulta e viewport mobile, com API simulada. A consulta também foi executada contra a API real do Supabase, somente para leitura, sem gravar pedidos.
