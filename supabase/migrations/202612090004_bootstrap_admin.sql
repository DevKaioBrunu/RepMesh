-- Chamada exclusiva do operador no servidor. O lock impede duas primeiras contas.
create or replace function public.bootstrap_first_admin(p_account uuid, p_nonce uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(820141);
  if exists (select 1 from public.profiles where role = 'admin') then
    raise exception 'Já existe uma conta administrativa';
  end if;
  if not exists (
    select 1 from auth.users u join public.profiles p on p.id = u.id
    where u.id = p_account and p.role = 'student'
      and u.raw_app_meta_data->>'admin_bootstrap_nonce' = p_nonce::text
      and not exists(select 1 from private.students s where s.account_id = p.id)
  ) then raise exception 'Conta de provisionamento inválida'; end if;
  update public.profiles set role = 'admin' where id = p_account;
  update auth.users set raw_app_meta_data = raw_app_meta_data - 'admin_bootstrap_nonce' where id = p_account;
end $$;
revoke all on function public.bootstrap_first_admin(uuid,uuid) from public, anon, authenticated;
grant execute on function public.bootstrap_first_admin(uuid,uuid) to service_role;
