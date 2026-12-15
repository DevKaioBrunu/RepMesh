-- Bloqueio é verificado pelo banco em cada operação, inclusive com JWT anterior.
create or replace function public.actor_unblocked() returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and blocked_at is null);
$$;
revoke all on function public.actor_unblocked() from public,anon,authenticated;
grant execute on function public.actor_unblocked() to authenticated;

create or replace function public.is_teacher() returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='teacher' and blocked_at is null);
$$;

-- RLS restritiva soma-se às regras existentes de cada tabela.
do $$
declare t text;
begin
 foreach t in array array['profiles','relationships','invitations','exercises','plans','plan_versions','sessions','set_logs'] loop
   execute format('drop policy if exists actor_not_blocked on public.%I',t);
   execute format('create policy actor_not_blocked on public.%I as restrictive for select to authenticated using (public.actor_unblocked())',t);
 end loop;
end $$;

-- Todas as funções de escrita diretamente concedidas a authenticated devem
-- conferir a situação atual antes de executar com privilégios do proprietário.
do $$
declare f record; definition text; rewritten text;
begin
 for f in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   join pg_language l on l.oid=p.prolang
   where n.nspname='public' and p.prosecdef and l.lanname='plpgsql'
   and has_function_privilege('authenticated',p.oid,'execute')
 loop
   definition:=pg_get_functiondef(f.oid);
   if position('if not public.actor_unblocked() then' in definition)>0 then continue; end if;
   rewritten:=regexp_replace(definition, E'\\mbegin\\M', E'begin\n if not public.actor_unblocked() then raise exception ''Acesso negado''; end if;', 'i');
   if rewritten=definition then raise exception 'Não foi possível proteger função %',f.oid::regprocedure; end if;
   execute rewritten;
 end loop;
end $$;

-- Cadastro direto usa service_role e recebe o professor como argumento.
do $$
declare f regprocedure; definition text; rewritten text;
begin
 foreach f in array array['public.reserve_direct_student(uuid,text)'::regprocedure,'public.finish_direct_student(uuid,uuid,uuid,text,text,text)'::regprocedure] loop
   definition:=pg_get_functiondef(f);
   if position('id=p_teacher and role=''teacher'' and blocked_at is null' in definition)>0 then continue; end if;
   rewritten:=replace(definition, 'id=p_teacher and role=''teacher''', 'id=p_teacher and role=''teacher'' and blocked_at is null');
   if rewritten=definition and position('id=p_teacher and role=''teacher'' and blocked_at is null' in definition)=0 then raise exception 'Não foi possível proteger cadastro direto'; end if;
   execute rewritten;
 end loop;
end $$;

create or replace function public.admin_set_teacher_block(p_teacher uuid,p_blocked boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if not public.is_admin() then raise exception 'Acesso negado'; end if;
 if p_blocked is null then raise exception 'Situação inválida'; end if;
 update public.profiles set blocked_at=case when p_blocked then coalesce(blocked_at,now()) else null end
 where id=p_teacher and role='teacher';
 if not found then raise exception 'Professor indisponível'; end if;
end $$;
revoke all on function public.admin_set_teacher_block(uuid,boolean) from public,anon,authenticated;
grant execute on function public.admin_set_teacher_block(uuid,boolean) to authenticated;
