-- Consultas e correções de professores só são permitidas ao administrador.
create or replace function public.admin_list_teachers()
returns table(id uuid, name text, email text, blocked_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
 if not public.is_admin() then raise exception 'Acesso negado'; end if;
 return query select p.id, p.name, u.email::text, p.blocked_at
 from public.profiles p join auth.users u on u.id=p.id
 where p.role='teacher' order by p.name, p.id;
end $$;

create or replace function public.admin_rename_teacher(p_teacher uuid,p_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if not public.is_admin() then raise exception 'Acesso negado'; end if;
 if p_name is null or length(trim(p_name)) not between 2 and 100 then raise exception 'Nome inválido'; end if;
 update public.profiles set name=trim(p_name) where id=p_teacher and role='teacher';
 if not found then raise exception 'Professor indisponível'; end if;
end $$;
revoke all on function public.admin_list_teachers(),public.admin_rename_teacher(uuid,text) from public,anon,authenticated;
grant execute on function public.admin_list_teachers(),public.admin_rename_teacher(uuid,text) to authenticated;
