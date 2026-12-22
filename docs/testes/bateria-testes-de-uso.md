# Bateria de testes de uso do InflowMarket

Roteiro de homologação funcional e exploratória. Execute em ambiente de teste com dados próprios. Vendas, pagamentos, devoluções, cancelamentos e alterações de usuários modificam dados e podem movimentar estoque.

## Preparação

- Criar duas lojas A e B, um gerente e um vendedor por loja e um desenvolvedor autorizado.
- Na loja A, cadastrar dois clientes, dois fornecedores e três produtos com preços e estoques conhecidos. Na B, cadastrar registros com nomes distintos.
- Preparar uma venda a prazo de R$ 100,00 e outra de R$ 200,00 para o mesmo cliente, com vencimentos distintos. Registrar os identificadores e saldos iniciais.
- Preparar uma entrada finalizada de R$ 300,00 e uma entrada em aberto. Usar dados fictícios e comprovantes de teste.
- Usar desktop e celular ou emulação de 375 px. Testar temas claro e escuro.
- Registrar executor, data, ambiente, versão, resultado e evidência de cada caso.

**Prioridade** P0 impede uso seguro ou integridade financeira, P1 compromete um fluxo importante, P2 afeta a experiência. Resultados possíveis são Passou, Falhou, Bloqueado e Não executado.

## 1. Acesso e permissões

| ID | Prioridade | Procedimento | Resultado esperado |
|---|---|---|---|
| A01 | P0 | Entrar com gerente da loja A. | Sessão aberta e dashboard disponível. |
| A02 | P0 | Entrar com vendedor da loja A. | Abertura no PDV e acesso restrito às rotas permitidas. |
| A03 | P0 | Abrir /dashboard, /financeiro e /usuarios como vendedor. | Acesso negado. |
| A04 | P0 | Tentar consultar registros da loja B com gerente A. | Nenhum dado da loja B é exibido. |
| A05 | P0 | Abrir uma venda da loja B pela URL com gerente A. | Consulta recusada. |
| A06 | P1 | Informar senha incorreta e depois correta. | Erro legível e entrada bem-sucedida na segunda tentativa. |
| A07 | P1 | Solicitar redefinição de senha para conta de teste. | Link válido permite redefinir e entrar. |
| A08 | P1 | Voltar à aba após pausa e atualizar a página. | Sessão válida permanece ativa. Sessão expirada solicita autenticação. |
| A09 | P0 | Sair e tentar abrir uma rota protegida. | Redirecionamento para login. |
| A10 | P1 | Entrar como desenvolvedor e consultar lojas autorizadas. | Acesso segue as permissões globais existentes. |

## 2. Cadastros e estoque

| ID | Prioridade | Procedimento | Resultado esperado |
|---|---|---|---|
| C01 | P1 | Cadastrar cliente com dados válidos e pesquisar pelo nome. | Cliente aparece na loja correta. |
| C02 | P1 | Editar telefone e recarregar. | Alteração persistida. |
| C03 | P1 | Tentar salvar cadastro sem campos obrigatórios. | Validação impede gravação. |
| C04 | P1 | Cadastrar produto com nome e unidade válidos. | Produto disponível no catálogo autorizado. |
| C05 | P1 | Desativar produto de teste e abrir o PDV. | Produto inativo não pode ser vendido. |
| C06 | P1 | Cadastrar fornecedor e consultar sua ficha. | Dados e ações correspondem ao fornecedor escolhido. |
| C07 | P0 | Finalizar entrada de mercadoria com quantidade conhecida. | Estoque aumenta exatamente pela quantidade informada. |
| C08 | P0 | Reabrir a tela após finalizar a entrada. | Não ocorre nova entrada nem duplicação do estoque. |

## 3. PDV e vendas

| ID | Prioridade | Procedimento | Resultado esperado |
|---|---|---|---|
| V01 | P0 | Vender à vista por PIX com dois produtos. | Total correto, venda única, pagamento registrado e estoque reduzido. |
| V02 | P0 | Vender à vista em dinheiro e cartão em vendas separadas. | Cada modalidade fica registrada na venda correspondente. |
| V03 | P0 | Vender a prazo para cliente cadastrado. | Saldo e vencimento corretos, sem recebimento fictício. |
| V04 | P1 | Alterar quantidade e preço permitido antes de finalizar. | Subtotais e total refletem a alteração. |
| V05 | P1 | Consultar sugestão de preço de produto já comprado pelo cliente. | Sugestão corresponde ao histórico disponível para esse cliente e produto. |
| V06 | P0 | Tentar finalizar carrinho vazio ou quantidade inválida. | Venda não é criada. |
| V07 | P0 | Vender acima do estoque com política Bloquear. | Venda rejeitada sem movimentação. |
| V08 | P0 | Repetir com política Permitir em loja de teste. | Venda segue a política e o saldo é atualizado uma única vez. |
| V09 | P0 | Clicar duas vezes em finalizar ou repetir após falha de resposta. | Uma única venda e uma única saída por item. |
| V10 | P1 | Abrir a venda em Vendas e consultar o romaneio. | Cliente, itens, quantidades e valores conferem. |
| V11 | P1 | Imprimir romaneio em PDF A5 e abrir compartilhamento. | Documento completo e link autenticado; sem controles de acompanhamento. |
| V12 | P0 | Cancelar venda a prazo elegível, informando motivo. | Venda cancelada, saldo zerado e estoque recomposto uma vez. |
| V13 | P0 | Tentar cancelar venda com pagamento registrado. | Cancelamento bloqueado. |
| V14 | P0 | Registrar devolução parcial como gerente. | Estoque reposto, saldo abatido e extrato atualizado. |
| V15 | P0 | Devolver valor superior à dívida restante. | Sistema exige confirmação do estorno externo e separa abatimento e estorno. |
| V16 | P0 | Tentar devolver acima da quantidade vendida ainda disponível. | Operação recusada sem alteração de estoque ou saldo. |
| V17 | P1 | Inspecionar romaneio após a atualização. | Ausentes os botões Registrar saída e Registrar entrega, progresso e histórico de entrega. |

## 4. Contas a receber

| ID | Prioridade | Procedimento | Resultado esperado |
|---|---|---|---|
| F01 | P0 | Receber R$ 40,00 do pedido de R$ 100,00 por PIX. | Pedido fica com saldo de R$ 60,00 e pagamento único de R$ 40,00. |
| F02 | P0 | Receber R$ 20,00 direcionados ao pedido de R$ 200,00. | Apenas esse pedido é abatido. |
| F03 | P0 | Receber R$ 100,00 no saldo geral dos dois pedidos após F01 e F02. | FIFO abate R$ 60,00 do mais antigo pela data da compra e R$ 40,00 do outro. |
| F04 | P0 | Informar valor acima do saldo, zero ou negativo. | Registro rejeitado. |
| F05 | P0 | Repetir tentativa de pagamento após interrupção de rede. | Não há pagamento duplicado. |
| F06 | P1 | Anexar comprovante permitido e consultá-lo com gerente. | Comprovante associado ao pagamento correto. |
| F07 | P1 | Filtrar extrato por pagamentos e período. | Apenas registros correspondentes aparecem, com saldo progressivo consistente. |
| F08 | P1 | Exportar extrato CSV e PDF. | Valores, datas e cliente correspondem ao filtro e ao saldo indicado. |
| F09 | P1 | Consultar títulos vencidos, de hoje e futuros. | Classificação segue o calendário de São Paulo. |
| F10 | P0 | Tentar receber pagamento como vendedor. | Operação recusada. |

## 5. Fornecedores

| ID | Prioridade | Procedimento | Resultado esperado |
|---|---|---|---|
| S01 | P1 | Abrir Débitos de um fornecedor. | Apenas entradas finalizadas compõem os títulos. |
| S02 | P0 | Registrar R$ 100,00 em uma entrada de R$ 300,00. | Saldo passa a R$ 200,00. |
| S03 | P0 | Registrar frete de R$ 30,00 na mesma entrada. | Saldo passa a R$ 170,00. |
| S04 | P0 | Estornar o lançamento de frete com motivo. | Saldo volta a R$ 200,00 e lançamento original permanece auditável. |
| S05 | P0 | Tentar pagar R$ 201,00 ou informar data inválida. | Sistema rejeita e mantém saldo. |
| S06 | P1 | Filtrar por fornecedor, situação e buscar texto. | Lista e paginação respeitam os filtros; totais seguem o fornecedor selecionado. |
| S07 | P0 | Tentar acessar título de outra loja ou registrar como vendedor. | Acesso recusado. |

## 6. Dashboard e relatório diário

| ID | Prioridade | Procedimento | Resultado esperado |
|---|---|---|---|
| D01 | P1 | Abrir /dashboard e selecionar Hoje, Semana, Mês e Ano. | Indicadores e gráficos refletem o período. |
| D02 | P1 | Escolher datas personalizadas e recarregar a URL. | Intervalo preservado. |
| D03 | P1 | Informar início posterior ao fim. | Mensagem de validação e nenhuma consulta inválida. |
| D04 | P0 | Comparar faturamento com vendas válidas, canceladas e devoluções. | Canceladas excluídas e devoluções descontadas conforme a regra. |
| D05 | P1 | Selecionar período sem vendas. | Estado vazio e ticket zero, sem erros. |
| D06 | P1 | Selecionar ponto do gráfico e modalidade na legenda. | Valores e seleção correspondem aos dados. |
| D07 | P1 | Atualizar e simular falha de rede. | Falha informada e dados anteriores identificados quando disponíveis. |
| D08 | P1 | Gerar relatório diário de vários dias. | Pedidos agrupados por dia, totais corretos e navegação ao romaneio. |
| D09 | P1 | Voltar do romaneio ao relatório. | Período do relatório preservado. |

## 7. PDV offline e recuperação

Execute em homologação com catálogo previamente sincronizado. Desative a rede do navegador apenas no ambiente de teste.

| ID | Prioridade | Procedimento | Resultado esperado |
|---|---|---|---|
| O01 | P0 | Entrar online e abrir o PDV antes de desligar a rede. | Catálogo e sessão offline preparados. |
| O02 | P0 | Desligar a rede e finalizar venda permitida. | Venda fica na fila local com indicação de sincronização pendente. |
| O03 | P0 | Recarregar a página ainda offline. | Venda pendente permanece disponível. |
| O04 | P0 | Restabelecer a rede. | Fila sincroniza uma vez e estoque e saldo são conciliados. |
| O05 | P0 | Interromper a resposta durante sincronização e tentar novamente. | Mesma chave retorna a mesma venda sem duplicação. |
| O06 | P0 | Usar dois operadores com estoque concorrente. | Política de estoque aplicada no servidor; conflitos ficam identificáveis. |
| O07 | P0 | Tentar usar sessão offline expirada. | Sistema solicita autenticação online. |
| O08 | P1 | Trocar operador no mesmo dispositivo. | Catálogo e fila não são expostos a outro usuário. |

## 8. Interface e regressão

| ID | Prioridade | Procedimento | Resultado esperado |
|---|---|---|---|
| U01 | P1 | Repetir navegação principal em 375 px. | Controles acessíveis e sem corte de conteúdo essencial. |
| U02 | P2 | Alternar tema claro e escuro. | Textos, gráficos e campos legíveis. |
| U03 | P1 | Usar teclado para abrir, preencher e fechar diálogos. | Foco visível e fechamento por Escape quando permitido. |
| U04 | P1 | Recarregar diretamente /dashboard, /vendas e /relatorio-diario. | Rotas carregam ou solicitam login conforme a sessão. |
| U05 | P1 | Clicar rapidamente entre filtros e páginas. | Resultado final corresponde à última seleção. |
| U06 | P2 | Abrir tabelas com muitos registros. | Busca, paginação e estados vazios permanecem utilizáveis. |

## Registro e encerramento

Copie uma linha por execução para a planilha de homologação.

| ID | Executor | Data | Versão | Resultado | Evidência ou defeito |
|---|---|---|---|---|---|
| | | | | Não executado | |

Priorize P0, depois P1 e P2. Para cada falha, registre passos, resultado observado, esperado e identificador de teste. Não inclua senhas, tokens ou dados pessoais nas evidências. Concilie vendas, pagamentos e estoque ao encerrar.

## Verificações automatizadas complementares

Na raiz do projeto, execute

```powershell
npm run build --prefix frontend
npm run lint --prefix frontend
node --test 'frontend/tests/*.test.mjs'
```

Os testes de navegador `frontend/tests/*.browser.js` incluem cenários com respostas simuladas e homologação offline. Consulte as instruções de cada arquivo e [homologação offline](../arquitetura/homologacao-pdv-offline.md). Testes SQL em `supabase/tests` exigem banco local preparado com as migrações. Execute-os apenas no ambiente de homologação.
