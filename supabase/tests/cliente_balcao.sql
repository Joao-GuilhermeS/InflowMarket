begin;

do $$
declare
  loja uuid := gen_random_uuid();
  balcao uuid;
  rejeitado boolean;
begin
  insert into public.tenant(id, nome) values (loja, 'Teste conta balcão');
  select id into strict balcao from public.cliente
    where tenant_id = loja and is_balcao and ativo;

  insert into public.cliente(tenant_id, nome) values (loja, 'Cliente comum');

  rejeitado := false;
  begin
    insert into public.cliente(tenant_id, nome, is_balcao) values (loja, 'Duplicada', true);
  exception when unique_violation then rejeitado := true;
  end;
  if not rejeitado then raise exception 'Conta duplicada aceita'; end if;

  rejeitado := false;
  begin
    update public.cliente set ativo = false where id = balcao;
  exception when raise_exception then rejeitado := true;
  end;
  if not rejeitado then raise exception 'Conta desativada'; end if;

  rejeitado := false;
  begin
    delete from public.cliente where id = balcao;
  exception when raise_exception then rejeitado := true;
  end;
  if not rejeitado then raise exception 'Conta excluída'; end if;
end;
$$;

rollback;
