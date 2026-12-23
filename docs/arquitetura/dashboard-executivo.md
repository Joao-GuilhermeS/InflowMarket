# Dashboard executivo

O dashboard está disponível em `/dashboard` para gerentes e desenvolvedores. Os filtros ficam na URL e usam o calendário de São Paulo. O vendedor continua entrando no PDV.

## Dados

A função `dashboard_executivo` agrega os dados no PostgreSQL com os privilégios do usuário e as políticas RLS. A consulta exige uma loja autorizada. A consulta sem loja é reservada ao desenvolvedor. Os totais são calculados no banco, sem depender do limite de linhas da API.

O faturamento considera vendas com romaneio, exclui cancelamentos e desconta devoluções registradas da venda original. Os recebimentos consideram pagamentos registrados na data do pagamento. O saldo de clientes e fornecedores representa a posição atual. O esquema atual não possui estoque mínimo por produto nem vencimento de fornecedores.

## Implantação e verificação

Aplique `20261222090000_dashboard_executivo.sql` após as migrações de contas de fornecedores. Execute `supabase/tests/dashboard_executivo.sql` em um banco de teste com acesso administrativo para verificar agregação e isolamento. O teste reverte seus dados.

Na pasta `frontend`, execute `npm run build`, `npm run lint` e `node --test tests/dashboard.test.mjs`.

## Dashboard com Canvas e indicadores

O gráfico principal usa Canvas 2D com projeção ortográfica fixa e três barras agrupadas por recorte: gastos com entradas finalizadas, vendas brutas e lucro (vendas menos entradas). A média móvel foi removida. O módulo é carregado sob demanda, limita a escala de pixels a 2 e inclui tooltip com margem. Períodos sem movimentação podem ser ocultados.

A posição atual reúne saldos, estoque e clientes ativos. A migração `20261222130000_dashboard_clientes_ativos.sql` acrescenta a contagem de clientes ativos à RPC existente. A migração `20261222150000_dashboard_financeiro_periodo.sql` disponibiliza a série financeira, formas de pagamento e recebimentos detalhados numa RPC protegida por tenant, adiciona destino Pix aos novos registros e habilita recebimentos por cheque. Aplique ambas após as migrações de fornecedores e permissões. Recebimentos Pix anteriores ao snapshot podem aparecer com destino não registrado, pois a chave histórica não era armazenada.

O botão Exportar Relatório gera CSV com resumo, evolução financeira e recebimentos; o gráfico de formas de pagamento abre `/recebimentos` com período e forma preenchidos. A tela, o gráfico e a exportação usam os mesmos dados da RPC `dashboard_financeiro_periodo`.

Na pasta `frontend`, execute `npm run test:dashboard` após instalar o Chromium com `npx playwright install chromium`. Os testes usam respostas simuladas e cobrem mobile, desktop, exportação e drill-down. Os testes SQL em `supabase/tests/dashboard_executivo.sql` e `supabase/tests/dashboard_financeiro_periodo.sql` exigem as migrações anteriores e executam com rollback.
