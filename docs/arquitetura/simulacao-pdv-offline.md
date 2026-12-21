# Simulação do PDV offline

## Resultado em 21/12/2026

A simulação utilizou Edge com Playwright e uma instância Supabase local isolada, com Auth, PostgREST e PostgreSQL reais. O projeto hospedado `Management-System-Project` não recebeu alterações.

| Cenário | Resultado observado |
| --- | --- |
| Venda online | Sincronizada e registrada |
| Carrinho offline após fechar e reabrir o navegador | Quantidade 3 recuperada e venda concluída |
| Lote offline | 100 vendas registradas em 17,3 s |
| Reconexão | 104 vendas sincronizadas em 2,9 s |
| Venda a prazo | Saldo devedor de R$ 2,00 registrado |
| Pix e cartão | Ambos exigiram confirmação manual do recebimento |
| Resposta perdida após gravação | Duas tentativas com a mesma chave, uma única venda |
| Troca de operador | Fila permaneceu vinculada ao operador original e sincronizou no retorno |
| Troca de loja | Catálogo separado e leitura e venda entre lojas bloqueadas |
| Sessão e autorização offline expiradas | Acesso bloqueado, venda pendente preservada e sincronizada após novo login |
| Atualização do PWA | Novo cache ativado após reinício e venda pendente preservada |
| Conflito de produto inválido | Servidor respondeu 400, revisão exibida e nova tentativa concluída |
| Duas abas | Uma chamada observada para a venda pendente |
| Backup e restauração | Dump local restaurado em banco temporário, com contagem e valor conferidos |

O banco terminou com 111 vendas, 111 chaves distintas, 111 origens e 111 saídas de estoque. Foram vendidos 114 kg por R$ 228,00. O estoque passou de 50 para −64 kg, conforme a regra de estoque flexível. A outra loja terminou com zero vendas.

Os tempos são de uma execução local com rede simulada. Latência do Supabase hospedado, perda física do dispositivo, limites de armazenamento e recebimento real por Pix ou cartão permanecem sem validação.

## Repetição

Use uma instância nova criada por `scripts/iniciar-homologacao-local.ps1`, conforme [homologação local](homologacao-pdv-offline.md). O arquivo temporário `inflow-simulacao-pdv-state.json` impede sobrescrever uma rodada anterior. Preserve-o enquanto precisar verificar a rodada. Para nova rodada, use um ambiente local limpo e um novo estado.

Configure as variáveis locais `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` como descrito na homologação. A chave de serviço fica somente no processo de teste. Execute `node scripts/simular-pdv-local.mjs preparar`. Faça o build do frontend apontando para a API local e inicie o preview em `127.0.0.1:4176`.

Abra uma sessão persistente do Playwright CLI com Edge. Execute os arquivos `frontend/tests/simulacao-pdv-N.browser.js` com `run-code --filename`, na ordem de 1 a 11.

- Após o arquivo 1, feche o navegador e reabra com o mesmo perfil antes do arquivo 2.
- Após o arquivo 7, execute `node scripts/preparar-atualizacao-pwa-local.mjs --confirmar-dist-local` para alterar o build local. Execute o arquivo 8, feche e reabra o navegador com o mesmo perfil, e execute o arquivo 9.
- Execute `node scripts/simular-pdv-local.mjs testar-isolamento` e `node scripts/simular-pdv-local.mjs verificar` após o arquivo 11.
- Execute `scripts/testar-restauracao-local.ps1` para conferir a restauração em banco temporário.

Encerre o navegador, o preview e a instância local. Refaça o build para remover a alteração de teste do diretório `dist`.

## Correções dos avisos de lint

Foram separados o hook da fila, o contexto e o hook de autenticação dos componentes. Os imports foram atualizados. O cancelamento da assinatura Dexie e os contratos de autenticação foram mantidos.

Em `useRascunhoPDV.ts`, a referência de restauração é atualizada em efeito. A prontidão e os erros pertencem ao escopo atual. O lock permanece adquirido durante a edição e é liberado após as gravações pendentes. Em `PDV.tsx`, a confirmação manual é vinculada aos dados da venda e invalidada quando eles mudam, inclusive quando o total permanece igual.

A alteração elimina os cinco avisos relatados de exportação de componentes, referências e atualização de estado em efeitos. Nenhuma regra foi desativada. Lint, build e 23 testes automatizados passaram. A homologação em navegador e as contagens do banco não foram repetidas nesta rodada, pois a instância isolada estava desligada. Os números anteriores acima pertencem à homologação anterior.

Para homologar estas alterações, siga o procedimento de repetição acima em uma instância local nova. Inclua alterações de itens com total igual, restauração dos dados anteriores e nova confirmação manual de Pix e cartão. Confira as contagens, origens, saídas, saldo e isolamento antes de liberar.
