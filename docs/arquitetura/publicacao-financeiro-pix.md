# Publicação de dashboard, Pix e movimentações

## Versão

Esta entrega reúne indicadores financeiros por período, contas Pix por loja, seleção Pix no PDV e consulta de movimentações com correções auditadas. O frontend depende das novas RPCs e tabelas.

## Sequência de migrações

1. `20261222130000_dashboard_clientes_ativos.sql` atualiza os indicadores de clientes.
2. `20261222150000_dashboard_financeiro_periodo.sql` adiciona a série financeira, recebimentos e suporte a cheque.
3. `20261222233000_tenant_multiplas_contas_pix.sql` cria contas Pix e atualiza as RPCs de venda.
4. `20261223001000_movimentacoes_auditadas.sql` adiciona consultas e correções com histórico.

## Antes da publicação

- Validar backup e janela de manutenção do banco de produção.
- Confirmar o projeto vinculado com `supabase migration list --linked`.
- Conferir a lista com `supabase db push --linked --dry-run`.
- Conferir se as chaves Pix atuais têm nome do recebedor e cidade válidos para a migração. Lojas sem dados válidos precisarão cadastrar uma conta antes de vender por Pix.
- Validar em banco isolado com as migrações completas e os testes em `supabase/tests`.

## Publicação autorizada

1. Aplicar as migrações com `supabase db push --linked` após a revisão do dry-run.
2. Confirmar o histórico com `supabase migration list --linked`.
3. Publicar o frontend correspondente e verificar login, dashboard, venda Pix e consulta de movimentações em homologação ou com operações de teste autorizadas.
4. Conferir a sincronização de vendas offline pendentes e os destinos Pix antes de liberar o uso geral.

## Recuperação

Em caso de falha, interromper a publicação do frontend e verificar o histórico de migrações. Preferir uma nova migração corretiva após análise do banco. Restaurar backup exige avaliação de transações ocorridas desde a cópia. Não editar migrações já aplicadas nem executar `db reset` em produção.
