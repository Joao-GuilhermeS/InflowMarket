# Continuidade do PDV

## Objetivo

Manter o PDV disponível durante falhas de internet ou do Supabase em terminais previamente preparados. A nuvem continua sendo a referência para vendas consolidadas, financeiro e estoque. O saldo de estoque pode ficar negativo e cada saída deve ter rastreabilidade.

## Arquitetura

O navegador serve a aplicação pelo cache da PWA e guarda catálogos e operações no IndexedDB. Uma fila durável envia cada venda à RPC `registrar_venda` com a mesma chave UUID e o mesmo conteúdo até receber confirmação. A RPC valida novamente identidade, loja e dados e consolida os efeitos em uma transação. A fila mantém o resultado confirmado e os dados de auditoria. A sincronização roda com a aplicação aberta e na retomada de conexão, sem depender de Background Sync.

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
- [ ] Catálogo local
- [ ] Identidade offline
- [ ] Venda local
- [ ] Consolidação
- [ ] Sincronização
- [ ] Operação
- [ ] Homologação e publicação

## Verificação inicial

- `cd frontend; node --test tests/offline-database.test.mjs`
- `cd frontend; npm run build`
- `cd frontend; npm run lint`
- Validado no Edge com Playwright que a página de login recarrega sem rede após a instalação e ativação do service worker.
- O PDV ainda exige conexão. A fila está disponível como infraestrutura e ainda não envia operações ao Supabase.
- A liberação offline depende dos marcos seguintes e de homologação com Supabase real.

## Cuidados de dependências

O `npm audit` inicial encontrou vulnerabilidades em dependências diretas e transitivas, incluindo ferramentas de build. Revisar os avisos e atualizar versões compatíveis em homologação antes da publicação. Evitar atualizações automáticas com `--force` sem validar o build e os testes.
