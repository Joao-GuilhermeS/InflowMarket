# Dashboard executivo

O dashboard está disponível em `/dashboard` para gerentes e desenvolvedores. Os filtros ficam na URL e usam o calendário de São Paulo. O vendedor continua entrando no PDV.

## Dados

A função `dashboard_executivo` agrega os dados no PostgreSQL com os privilégios do usuário e as políticas RLS. A consulta exige uma loja autorizada. A consulta sem loja é reservada ao desenvolvedor. Os totais são calculados no banco, sem depender do limite de linhas da API.

O faturamento considera vendas com romaneio, exclui cancelamentos e desconta devoluções registradas da venda original. Os recebimentos consideram pagamentos registrados na data do pagamento. O saldo de clientes e fornecedores representa a posição atual. O esquema atual não possui estoque mínimo por produto nem vencimento de fornecedores.

## Implantação e verificação

Aplique `20261222090000_dashboard_executivo.sql` após as migrações de contas de fornecedores. Execute `supabase/tests/dashboard_executivo.sql` em um banco de teste com acesso administrativo para verificar agregação e isolamento. O teste reverte seus dados.

Na pasta `frontend`, execute `npm run build`, `npm run lint` e `node --test tests/dashboard.test.mjs`.
