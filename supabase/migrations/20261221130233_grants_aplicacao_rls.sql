-- Instalações novas podem iniciar sem exposição automática das tabelas.
-- Conceder apenas operações usadas pela aplicação. As políticas RLS continuam
-- determinando quais linhas cada perfil pode acessar.
revoke all on table public.tenant, public.usuario, public.cliente, public.produto,
  public.fornecedor, public.entrada_mercadoria, public.item_entrada, public.venda,
  public.item_venda, public.romaneio, public.romaneio_evento, public.conta_cliente,
  public.pagamento, public.pagamento_aplicacao, public.devolucao, public.item_devolucao,
  public.movimentacao_estoque, public.historico, public.cobranca, public.cobranca_venda,
  public.tenant_contador from public, anon, authenticated;

grant select on table public.tenant, public.usuario, public.cliente, public.produto,
  public.fornecedor, public.entrada_mercadoria, public.item_entrada, public.venda,
  public.item_venda, public.romaneio, public.romaneio_evento, public.conta_cliente,
  public.pagamento, public.pagamento_aplicacao, public.devolucao, public.item_devolucao,
  public.movimentacao_estoque, public.historico, public.cobranca, public.cobranca_venda
  to authenticated;

grant insert (tenant_id,nome,cpf_cnpj,telefone,email,endereco,tipo,ativo),
  update (nome,cpf_cnpj,telefone,email,endereco,tipo,ativo) on public.cliente to authenticated;
grant delete on public.cliente to authenticated;
grant insert (tenant_id,nome,descricao,unidade,ativo),
  update (nome,descricao,unidade,ativo) on public.produto to authenticated;
grant delete on public.produto to authenticated;
grant insert (tenant_id,nome,documento,telefone,email,endereco,ativo),
  update (nome,documento,telefone,email,endereco,ativo) on public.fornecedor to authenticated;
grant delete on public.fornecedor to authenticated;
grant update (nome,documento,telefone,email,endereco,logo,ativo) on public.tenant to authenticated;
grant insert (tenant_id,fornecedor_id,usuario_id,observacao,status),
  delete on public.entrada_mercadoria to authenticated;
grant insert (entrada_id,produto_id,quantidade,custo_unitario,valor_total) on public.item_entrada to authenticated;

-- A função de gestão de equipe é SECURITY INVOKER e só é chamada pelo servidor.
grant select, update on public.tenant to service_role;
grant select, insert, update on public.usuario to service_role;
grant select, insert on public.historico to service_role;
