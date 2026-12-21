# Segurança e integridade de vendas

## Implementação

- `registrar_venda` cria venda, itens, movimentações, recebimento à vista e romaneio na mesma transação. Valida loja, cliente, produto, vendedor e condições de pagamento.
- O vendedor registra vendas em seu próprio nome. Gerentes podem selecionar um vendedor ativo da loja.
- A chave de tentativa identifica a operação por loja e usuário. Uma repetição com os mesmos dados devolve a venda original. Dados diferentes com a mesma chave são rejeitados.
- A API deixa de permitir escrita direta em vendas consolidadas, itens, romaneios, saldos financeiros, histórico e movimentações. Os contadores legados deixam de ser executáveis pelos usuários da API.
- A política de estoque por loja começa em **Permitir estoque negativo**, preservando o comportamento anterior. Gerentes podem selecionar **Bloquear venda sem saldo suficiente** em Produtos. A alteração é auditada e a validação ocorre no banco com bloqueio dos produtos.
- O cancelamento exige gerente ou desenvolvedor e motivo. Está disponível para vendas a prazo sem recebimento, saída, entrega ou devolução. Recompõe o estoque, baixa a dívida e registra o histórico na mesma transação. Vendas com recebimento ou movimentação operacional exigem tratamento específico por devolução e eventual estorno externo.
- O painel e a lista de vendas consideram a existência de romaneio para excluir rascunhos antigos. O painel considera apenas entradas finalizadas.

## Limites

A chave da venda permanece na memória da tela do PDV durante as tentativas. Recarregar ou fechar a página perde essa chave. Após uma resposta incerta, consulte o histórico antes de iniciar outra venda se a tela tiver sido fechada. Rascunhos anteriores permanecem no banco para conciliação manual.

O cancelamento de vendas pagas ou já expedidas não foi automatizado. O histórico legado continua sujeito às limitações documentadas em `modulo-financeiro.md`. A migração não reconstrói eventos antigos nem altera saldos existentes.

## Implantação

1. Validar em ambiente de homologação com cópia protegida dos dados e backup recuperável.
2. Aplicar `20261221080000_vendas_transacionais.sql` pelo fluxo de migrações do Supabase.
3. Publicar o frontend correspondente na mesma janela. O frontend antigo depende das permissões de escrita revogadas e deixa de registrar vendas após a migração.
4. Conferir venda à vista, venda a prazo, baixa, devolução, entrada, cancelamento elegível e política de estoque com contas de teste.
5. Monitorar erros de RPC e divergências entre estoque, movimentações e saldos. Em caso de falha, interromper novas vendas e planejar a reversão com base no backup e nas permissões anteriores. Evitar reabrir permissões indiscriminadamente.

## Verificação

- `cd frontend; npm run build`
- `cd frontend; npm run lint`
- `cd frontend; node --test tests/*.test.mjs`
- Executar `supabase/tests/vendas_transacionais.sql`, `contas_receber.sql`, `romaneio_operacional.sql` e `usuarios_permissoes.sql` em conexão administrativa de teste após aplicar as migrações. As fixtures são revertidas.
- Os testes de navegador `last-price.browser.js` e `riscos-tecnicos.browser.js` usam Playwright CLI e respostas simuladas no servidor local da porta 3183.

Os testes SQL foram executados em PostgreSQL em memória com funções de autenticação simuladas. A concorrência entre conexões reais, as permissões efetivas do projeto remoto e a integração PostgREST ainda precisam de validação em homologação.
