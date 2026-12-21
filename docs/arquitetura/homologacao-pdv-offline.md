# Homologação do PDV offline

## Resultado

Em 21/12/2026, o fluxo offline passou em uma instância Supabase local isolada, com Auth, PostgREST e PostgreSQL reais. Dois contextos de navegador usaram operadores distintos da mesma loja, venderam sem rede e reconectaram. O estoque de tomate passou de 5 para −3 kg. Cada venda produziu uma origem e uma saída.

Uma chamada simultânea duplicada à RPC retornou a mesma venda. O banco terminou com três vendas, três origens e três saídas. O produto do teste de idempotência passou de 10 para 8.

Foram aprovados os seis testes SQL, os 23 testes de frontend, o build e o lint com avisos. O Advisor local não encontrou problemas no nível consultado.

## Correções encontradas

Uma instalação nova apresentou falta de privilégios nas tabelas, impedindo consultas do aplicativo. A migração `20261221130233_grants_aplicacao_rls.sql` concede operações específicas e mantém RLS. A migração `20261221130815_restringe_helpers_rls.sql` limita a execução anônima dos auxiliares de autorização.

## Projeto hospedado

O CLI confirmou que `Management-System-Project` possui o identificador `eedbrqevettzscrjnexx`, igual ao vínculo do repositório. O projeto `IMOB-Project` do conector possui outro identificador.

A consulta remota mostrou quatro migrações pendentes, incluindo rastreio offline, limite de data, grants e restrição dos auxiliares. Nenhuma migração foi aplicada ao projeto hospedado.

O Advisor remoto apontou seis avisos de funções definidoras acessíveis anonimamente, onze avisos de funções acessíveis a autenticados e um aviso de proteção contra senhas vazadas. A restrição anônima foi validada localmente. As RPCs autenticadas exigem revisão de autorização conforme seu uso. A proteção de senhas deve ser avaliada nas configurações do Auth.

## Pendências de produção

- Revisar os avisos de dependências. O `npm audit --omit=dev` reportou 9 moderados, 4 altos e 1 crítico, incluindo dependências transitivas.
- Validar backup e janela de implantação antes de aplicar as migrações pendentes ao projeto hospedado.
- Testar a função de equipe no ambiente hospedado e a configuração de Auth. O teste local executou a função SQL com o papel de serviço.
- A validação com dois caixas usou rede do navegador desativada e banco local real. A latência e a disponibilidade do ambiente hospedado permanecem sem medição.

## Repetição do teste local

O script `scripts/iniciar-homologacao-local.ps1` cria uma instância isolada nas portas 55321 e 55322. Ele recusa sobrescrever uma pasta ou instância existente. Requer Docker em execução e dependências do projeto instaladas.

O script `scripts/homologar-pdv-local.mjs` prepara dois usuários de teste e verifica as contagens após o teste de navegador. Configure `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` com os valores da instância local. As chaves de serviço são usadas apenas no processo de preparação e nunca no frontend.

1. Inicie a instância isolada e execute `node scripts/homologar-pdv-local.mjs preparar`.
2. Faça o build do frontend com `VITE_SUPABASE_URL=http://127.0.0.1:55321` e a chave pública local em `VITE_SUPABASE_PUBLISHABLE_KEY`. Inicie o preview na porta 4176.
3. Abra uma sessão Playwright CLI no preview e execute `run-code --filename frontend/tests/offline-pdv-real.browser.js`.
4. Execute `node scripts/homologar-pdv-local.mjs verificar`. A repetição usa a mesma chave da RPC.
5. Encerre o preview e a instância isolada com `supabase --workdir <pasta> stop` para preservar o banco local.

O estado do teste fica em `inflow-homologacao-pdv-state.json` na pasta temporária do sistema. Uma nova rodada exige uma instância limpa e um novo estado. Não reutilize esses comandos com um projeto hospedado.
