# Verificação de produção em 23/12/2026

O alias [inflowmarket.vercel.app](https://inflowmarket.vercel.app) apontava para o SHA `6e13283`, com estado READY em produção. O commit `da1d4c9` está no histórico. A branch local `main` foi avançada até `origin/main` por fast-forward, sem trocar a árvore de trabalho.

O projeto Supabase vinculado (`eedbrqevettzscrjnexx`) corresponde à URL incorporada no bundle de produção. Nenhuma credencial foi registrada.

## Migrações

O histórico remoto contém as quatro migrações previstas, na ordem abaixo.

1. `20261222130000_dashboard_clientes_ativos`
2. `20261222150000_dashboard_financeiro_periodo`
3. `20261222233000_tenant_multiplas_contas_pix`
4. `20261223001000_movimentacoes_auditadas`

O dry-run retornou `upToDate: true` e `migrations: []`. Nenhuma migração foi reaplicada. A tabela `movimentacao_correcao` existe com RLS habilitada. As três RPCs de movimentações existem e têm execução para `authenticated`, sem execução para `anon`.

As três lojas com chave Pix legada tinham dados válidos para a migração. Duas lojas ativas não têm conta Pix ativa e precisam cadastrá-la para usar Pix.

## Validação

- Build do frontend aprovado.
- 16 testes Playwright aprovados em desktop e mobile, com respostas simuladas.
- Em uma cópia local isolada, testes SQL de recebimento, correção auditada, listagem de movimentações, pagamento a fornecedor e contas Pix aprovados com dados fictícios revertidos.
- Os arquivos de dashboard, recebimentos, PDV, usuários e movimentações responderam HTTP 200 no domínio publicado.
- Nenhum lançamento real de cliente foi alterado durante a verificação.

A opção Movimentações foi acrescentada ao menu operacional para facilitar o acesso de gerentes e desenvolvedores. A publicação dessa melhoria deve ser confirmada pelo SHA do novo deploy.
