# Continuidade do PDV

## Objetivo

Manter o PDV disponível durante falhas de internet ou do Supabase em terminais previamente preparados. A nuvem continua sendo a referência para vendas consolidadas, financeiro e estoque. O saldo de estoque pode ficar negativo e cada saída deve ter rastreabilidade.

## Arquitetura

O navegador serve a aplicação pelo cache da PWA e guarda catálogos e operações no IndexedDB. Uma fila durável envia cada venda à RPC `registrar_venda_offline` com a mesma chave UUID e o mesmo conteúdo até receber confirmação. A RPC valida novamente identidade, loja e dados e consolida os efeitos em uma transação. A fila mantém o resultado confirmado e os dados de auditoria. A sincronização roda com a aplicação aberta e na retomada de conexão, sem depender de Background Sync.

Contas Pix ativas da loja são incluídas no catálogo local. Ao escolher Pix no caixa, o operador seleciona o destino e o PDV gera um QR Code com o total atualizado. O identificador da conta acompanha a venda na fila; no servidor, a conta é revalidada para a mesma loja e os dados da chave são registrados como snapshot na venda e no recebimento. No modo offline, só é possível selecionar contas presentes no catálogo previamente sincronizado. Contas são cadastradas, editadas ou desativadas em **Usuários > Configurações da loja**; contas usadas em vendas não são removidas do histórico.

Cada registro local pertence a uma loja e a um operador. O terminal tem identificador próprio. Os horários de operação e de recebimento devem ser preservados. O navegador é armazenamento sujeito a limpeza e falha física. Monitorar pendências e definir procedimento de recuperação é obrigatório antes de uso em produção.

## Marcos e critérios de aceite

1. **Fundação** — registrar plano, versões do esquema local, tipos e fila transacional. Testar persistência, isolamento por loja e chave imutável.
2. **PWA** — manifesto, ícones, cache dos arquivos da aplicação e atualização controlada. Validar build de produção, instalação e recarga sem rede. Não armazenar respostas autenticadas no cache HTTP da PWA.
3. **Catálogo local** — sincronizar produtos, clientes, vendedores e dados da loja com paginação e registro de atualização. Mostrar idade dos dados e impedir uso de catálogo incompleto.
4. **Identidade offline** — permitir apenas operadores previamente autenticados em terminal preparado, com prazo e revogação na reconexão. Definir política de saída e proteção dos dados locais. Testar sessão expirada e troca de loja.
5. **Venda local** — persistir carrinho e venda antes do envio, com UUID, terminal, operador, horário e cópia dos dados do comprovante. Atualizar estoque estimado e permitir saldo negativo conforme a política definida. Emitir romaneio provisório identificado como pendente. Testar fechamento e reabertura.
6. **Consolidação** — adaptar a RPC para preservar origem e horário da operação, validar acesso atual e registrar os movimentos e financeiro atomicamente. Repetir a mesma chave sem duplicar. Testar resposta perdida e vendas concorrentes. Verificar a política de estoque por loja antes de habilitar o modo offline.
7. **Sincronização** — processar a fila por terminal, com exclusão mútua entre abas, tentativas progressivas e classificação de falhas. Conflitos e autorização expirada exigem revisão ou novo login. Nunca descartar uma venda sem confirmação.
8. **Operação** — mostrar conectividade real, quantidade de pendências, última sincronização e motivos de conflito. Disponibilizar revisão e reenvio com a mesma chave. Tratar pagamentos informados e confirmados separadamente. Avaliar contingência fiscal quando aplicável.
9. **Homologação e publicação** — testar queda antes e depois da resposta, múltiplas abas e caixas, falta de espaço, atualização da PWA, sessão revogada e restauração de conexão. Validar em homologação com banco real, backup e procedimento de reversão. Liberar gradualmente após aceite.

## Limites de segurança

O acesso offline precisa de autorização local limitada e não pode garantir revogação imediata sem rede. O servidor sempre revalida a autorização. Não armazenar senhas ou chaves privilegiadas no cliente. Evitar dados pessoais além dos necessários ao PDV. Pagamentos PIX e cartão dependem de confirmação externa.

## Referências rápidas

- [PWA com Vite](https://vite-pwa-org.netlify.app/guide/)
- [Service workers](https://web.dev/learn/pwa/service-workers)
- [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB)
- [Dexie e React](https://dexie.org/docs/Tutorial/React)
- [Sessões Supabase](https://supabase.com/docs/guides/auth/sessions)
- [Funções PostgreSQL](https://supabase.com/docs/guides/database/functions)
- [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Progresso

- [x] Fundação — esquema local versionado e operações transacionais de fila, com testes automatizados.
- [x] PWA — manifesto, ícones e precache do build. A nova versão aguarda o fechamento das abas controladas para ativar.
- [x] Catálogo local — download paginado e snapshot completo por loja e operador.
- [x] Identidade offline — acesso limitado ao PDV por até oito horas após a última validação online.
- [x] Venda local — carrinho recuperável, fila persistente e romaneio provisório.
- [x] Consolidação — RPC com origem, operador, horário e idempotência.
- [x] Sincronização — reservas entre abas, tentativas progressivas e preservação da chave.
- [x] Operação — painel de pendências, conflitos, reenvio e impressão provisória.
- [x] Homologação local com Supabase real — resultados em [homologação](homologacao-pdv-offline.md).
- [ ] Publicação no ambiente hospedado

## Verificação inicial

- `cd frontend; node --test tests/offline-*.test.mjs`
- `cd frontend; npm run build`
- `cd frontend; npm run lint`
- Validado no Edge com Playwright que a página de login recarrega sem rede após a instalação e ativação do service worker.
- Fluxo de venda offline, recuperação do carrinho, recarga, reconexão e perda da primeira resposta testados no Edge com Supabase simulado.
- Migrações e teste SQL de vendas offline executados em PostgreSQL em memória com autenticação simulada. A concorrência real e o ambiente hospedado ainda precisam de homologação.
- O marco de homologação e publicação permanece pendente.

## Uso e implantação

1. Em homologação, aplicar as migrações do Supabase, incluindo `20261221124255_rastreio_vendas_offline.sql`, `20261221125549_limita_data_venda_offline.sql` e `20261222233000_tenant_multiplas_contas_pix.sql`, antes de publicar o frontend correspondente.
2. Servir o frontend por HTTPS. Service Worker e Web Locks exigem contexto seguro, com exceção de localhost para testes.
3. Entrar online com o operador e abrir o PDV para preparar o catálogo. Cadastrar as contas Pix em **Usuários > Configurações da loja** e atualizar o PDV antes de operar offline. Confirmar que a loja usa a política `PERMITIR` para vender com estoque flexível durante a queda.
4. Desligar a rede, registrar uma venda, recarregar a página e conferir a fila. A impressão local é provisória e não tem validade fiscal.
5. Reconectar com a mesma conta. A fila envia a venda com a chave original e preserva os dados até a confirmação. Revisar os conflitos no painel.
6. Validar em banco real os movimentos, o financeiro, o vencimento, a auditoria, dois caixas simultâneos e sessões revogadas antes da liberação gradual.

O pagamento por Pix ou cartão exige confirmação explícita do operador após verificar o recebimento externo. O sistema não autoriza transações nesses meios.

O acesso offline depende do navegador previamente preparado e de uma autorização local ainda válida. A revogação só pode ser conhecida ao reconectar. Os dados locais podem ser acessados por quem controla o dispositivo. Usar contas e dispositivos protegidos, evitar limpeza do navegador com pendências e manter backup operacional. As vendas pendentes ficam vinculadas ao operador que as criou.

O estoque exibido localmente é estimado. A RPC aplica as movimentações consolidadas e a política vigente no servidor. Uma mudança de política ou desativação de cadastro pode gerar conflito que requer análise. Reenvios preservam a operação original.

Vendas ainda não consolidadas com mais de 30 dias exigem conciliação manual. A data do terminal é limitada a dez minutos no futuro. Repetições de vendas já consolidadas continuam idempotentes.

## Teste no navegador

Com o build de produção servido por `npm run preview -- --host 127.0.0.1 --port 4175`, executar em `frontend` o comando `npx --package @playwright/cli playwright-cli run-code --filename tests/offline-pdv.browser.js` em uma sessão de navegador aberta. O teste usa respostas simuladas e não grava no Supabase hospedado.

## Cuidados de dependências

O `npm audit` inicial encontrou vulnerabilidades em dependências diretas e transitivas, incluindo ferramentas de build. Revisar os avisos e atualizar versões compatíveis em homologação antes da publicação. Evitar atualizações automáticas com `--force` sem validar o build e os testes.
