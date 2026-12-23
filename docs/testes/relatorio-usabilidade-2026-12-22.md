# Relatório de usabilidade — 22/12/2026

## Escopo

Execução local com Vite, Microsoft Edge e Playwright CLI. Sessão de gerente e respostas da API simuladas com dados fictícios. As gravações ficaram bloqueadas. Foram verificadas as telas de dashboard, PDV, vendas, relatório diário, contas a receber, clientes, produtos, fornecedores, débitos de fornecedores, usuários e romaneio em 1440 e 375 px. A tela de login também foi verificada em 375 px.

## Resultado

- As 22 verificações de abertura das telas autenticadas concluíram sem erros de JavaScript ou rolagem horizontal da página.
- Dos 14 cenários de interação, 12 passaram e 2 falharam. Dos 4 cenários operacionais adicionais, 3 passaram e 1 falhou.
- Login passou nas verificações de exibição de senha, validação de e-mail e confirmação simulada de recuperação.
- O PDF do romaneio foi baixado e identificado pelo cabeçalho `%PDF-1.3`. O compartilhamento nativo em dispositivo físico não foi testado.

## Achados

| Prioridade | Tela | Observação | Recomendação |
| --- | --- | --- | --- |
| P1 | Clientes e produtos | Ao fechar o cadastro com Escape, o foco vai para o corpo da página. | Restaurar o foco ao botão que abriu o formulário. |
| P1 | Clientes | O elemento `dialog` do cadastro não tem nome acessível. | Associar o título ao próprio `dialog` com `aria-labelledby`. |
| P1 | PDV | Axe sinalizou contraste insuficiente em três elementos do total e da opção de venda selecionada, nas duas larguras. | Ajustar as cores e verificar novamente o contraste. |
| P2 | Romaneio | Em 375 px, a tabela com rolagem horizontal não recebe foco pelo teclado. | Tornar a região rolável acessível por teclado e dar-lhe um nome. |
| P2 | Navegação e financeiro | Axe sinalizou divergência entre texto visível e nome acessível na marca lateral em desktop e no cartão de cliente em celular. | Incluir o texto visível no nome acessível. |

## Evidências

Os resultados detalhados e capturas estão em `output/playwright/usabilidade-*.txt` e `output/playwright/usabilidade-*.png`. O PDF de teste está em `output/playwright/romaneio-usabilidade.pdf`.

Os testes incluíram filtros, buscas sem resultados, navegação móvel, abertura de romaneio, inclusão e remoção de item no carrinho, atalhos e fechamento de diálogos. Foi verificada a aplicação da classe de tema escuro, sem avaliação completa de contraste nesse tema. A auditoria automatizada com Axe cobriu critérios WCAG A/AA nas duas larguras. Não houve teste com participantes, transações reais ou homologação do banco de dados.
