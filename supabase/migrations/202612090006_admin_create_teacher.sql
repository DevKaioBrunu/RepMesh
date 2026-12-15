-- Apenas o servidor pode concluir o provisionamento; a identidade é nova e
-- carrega marca em app_metadata criada pelo servidor, nunca pelo cliente.
create or replace function public.admin_finish_teacher(p_admin uuid,p_teacher uuid,p_nonce uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if not exists(select 1 from public.profiles where id=p_admin and role='admin' and blocked_at is null) then raise exception 'Acesso negado'; end if;
 if not exists(select 1 from public.profiles p join auth.users u on u.id=p.id
   where p.id=p_teacher and p.role='student' and u.raw_app_meta_data->>'teacher_provision_nonce'=p_nonce::text
   and not exists(select 1 from private.students s where s.account_id=p.id)) then raise exception 'Conta indisponível'; end if;
 update public.profiles set role='teacher' where id=p_teacher;
 update auth.users set raw_app_meta_data=raw_app_meta_data-'teacher_provision_nonce' where id=p_teacher;
end $$;
revoke all on function public.admin_finish_teacher(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.admin_finish_teacher(uuid,uuid,uuid) to service_role;
