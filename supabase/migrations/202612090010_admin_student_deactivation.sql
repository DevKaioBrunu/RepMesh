-- Exclusão lógica: preserva identidades, prescrições e histórico.
alter table private.students add column if not exists deleted_at timestamptz;

do $$ declare t text; begin
 foreach t in array array['profiles','relationships','exercises','plans','plan_versions','sessions','set_logs'] loop
  execute format('drop policy if exists admin_read on public.%I', t);
 end loop;
end $$;
-- O administrador acessa somente a lista mínima via função própria.
do $$ declare t text; begin
 foreach t in array array['relationships','invitations','exercises','plans','plan_versions','sessions','set_logs'] loop
  execute format('drop policy if exists restrict_admin_read on public.%I', t);
  execute format('create policy restrict_admin_read on public.%I as restrictive for select to authenticated using (not public.is_admin())', t);
 end loop;
end $$;
revoke all on function public.admin_list_relationships(), public.admin_update_relationship(uuid,text,text,text,boolean),
 public.admin_save_plan(uuid,uuid,boolean,jsonb,int), public.admin_publish_plan(uuid,int) from public,anon,authenticated;

create or replace function public.admin_list_students()
returns table(id uuid, name text) language plpgsql stable security definer set search_path = '' as $$
begin
 if not public.is_admin() then raise exception 'Acesso negado'; end if;
 return query select s.id,coalesce(p.name,(select r.display_name from public.relationships r where r.student_id=s.id order by r.created_at,r.id limit 1),'Aluno')
 from private.students s left join public.profiles p on p.id=s.account_id where s.deleted_at is null
 order by 2,s.id;
end $$;

create or replace function public.admin_deactivate_student(p_student uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s private.students;
begin
 if not public.is_admin() then raise exception 'Acesso negado'; end if;
 select * into s from private.students where id=p_student for update;
 if s.id is null or s.deleted_at is not null then raise exception 'Aluno indisponível'; end if;
 if s.account_id is not null and not exists(select 1 from public.profiles where id=s.account_id and role='student') then raise exception 'Conta inválida para exclusão'; end if;
 -- Serializa com start_session, evitando sessão nova após o encerramento.
 if s.account_id is not null then perform pg_advisory_xact_lock(hashtext(s.account_id::text)); end if;
 update private.students set deleted_at=now() where id=s.id;
 update public.profiles set blocked_at=coalesce(blocked_at,now()) where id=s.account_id and role='student';
 update public.invitations set status='revoked' where status='pending' and relationship_id in (select id from public.relationships where student_id=s.id);
 update public.sessions set status='completed',completed_at=now(),rest_ends_at=null where status='in_progress' and relationship_id in (select id from public.relationships where student_id=s.id);
 update public.relationships set status='ended',ended_at=coalesce(ended_at,now()) where student_id=s.id and status<>'ended';
end $$;
revoke all on function public.admin_list_students(),public.admin_deactivate_student(uuid) from public,anon,authenticated;
grant execute on function public.admin_list_students(),public.admin_deactivate_student(uuid) to authenticated;

-- Bloqueia reativação acidental por novos cadastros ou pelo fluxo legado.
do $$
declare def text; changed text; f regprocedure;
begin
 f:='public.reserve_direct_student(uuid,text)'::regprocedure;
 def:=pg_get_functiondef(f);
 if position('if s.deleted_at is not null' in def)=0 then
   changed:=replace(def,' -- Só uma conta criada pelo servidor', ' if s.deleted_at is not null then raise exception ''Aluno indisponível''; end if;'||E'\n'||' -- Só uma conta criada pelo servidor');
   if changed=def then raise exception 'Não foi possível proteger reserva'; end if; execute changed;
 end if;
 f:='public.finish_direct_student(uuid,uuid,uuid,text,text,text)'::regprocedure;
 def:=pg_get_functiondef(f);
 if position('s.id is null or s.deleted_at is not null' in def)=0 then
   changed:=replace(def,'if s.id is null then raise exception', 'if s.id is null or s.deleted_at is not null then raise exception');
   if changed=def then raise exception 'Não foi possível proteger vínculo'; end if; execute changed;
 end if;
 f:='public.register_student(text,text,text,text,text)'::regprocedure;
 def:=pg_get_functiondef(f);
 if position('Aluno excluído indisponível' in def)=0 then
   changed:=replace(def,'insert into private.students(cpf) values', 'perform 1 from private.students where cpf=regexp_replace(p_cpf,''\D'','''',''g'') for update;'||E'\n'||' if exists(select 1 from private.students where cpf=regexp_replace(p_cpf,''\D'','''',''g'') and deleted_at is not null) then raise exception ''Aluno excluído indisponível''; end if;'||E'\n'||' insert into private.students(cpf) values');
   if changed=def then raise exception 'Não foi possível proteger cadastro legado'; end if; execute changed;
 end if;
end $$;
create or replace function public.resolve_student_login(p_cpf text)
returns text language sql stable security definer set search_path = '' as $$
 select u.email::text from private.students s join public.profiles p on p.id=s.account_id
 join auth.users u on u.id=p.id where public.cpf_valid(p_cpf)
 and s.cpf=regexp_replace(p_cpf,'\D','','g') and s.deleted_at is null
 and p.role='student' and p.blocked_at is null and u.email is not null;
$$;
