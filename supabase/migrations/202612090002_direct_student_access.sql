-- Operações exclusivas do servidor. Nenhuma função aceita CPF de clientes
-- autenticados diretamente, nem devolve identidade a professores via PostgREST.
create table if not exists private.student_login_throttle (
  id boolean primary key default true check (id),
  window_start timestamptz not null,
  attempts integer not null check (attempts >= 0)
);
alter table private.student_login_throttle enable row level security;
revoke all on private.student_login_throttle from public, anon, authenticated;

create or replace function public.reserve_direct_student(p_teacher uuid, p_cpf text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s private.students; candidate uuid;
begin
 if not exists(select 1 from public.profiles where id=p_teacher and role='teacher') then raise exception 'Acesso negado'; end if;
 if not public.cpf_valid(p_cpf) then raise exception 'CPF inválido'; end if;
 insert into private.students(cpf) values(regexp_replace(p_cpf,'\D','','g'))
 on conflict(cpf) do update set cpf=excluded.cpf returning * into s;
 -- Só uma conta criada pelo servidor para esta reserva pode ser recuperada.
 select u.id into candidate from auth.users u
 where u.email = s.id::text || '@student.gymsheet.invalid'
 and u.raw_app_meta_data->>'gymsheet_student_id' = s.id::text limit 1;
 return jsonb_build_object('student_id',s.id,'account_id',s.account_id,'candidate_id',candidate);
end $$;

create or replace function public.finish_direct_student(p_teacher uuid,p_student uuid,p_account uuid,p_name text,p_objective text,p_level text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare s private.students; rid uuid;
begin
 if not exists(select 1 from public.profiles where id=p_teacher and role='teacher') then raise exception 'Acesso negado'; end if;
 if length(trim(p_name)) not between 2 and 100 then raise exception 'Nome inválido'; end if;
 select * into s from private.students where id=p_student for update;
 if s.id is null then raise exception 'Cadastro indisponível'; end if;
 if s.account_id is not null then
   p_account:=s.account_id;
 elsif not exists(select 1 from auth.users u join public.profiles p on p.id=u.id
   where u.id=p_account and p.role='student' and u.email=s.id::text || '@student.gymsheet.invalid'
     and u.raw_app_meta_data->>'gymsheet_student_id'=s.id::text) then
   raise exception 'Conta indisponível';
 else
   update private.students set account_id=p_account where id=s.id;
 end if;
 if not exists(select 1 from public.profiles where id=p_account and role='student') then raise exception 'Conta indisponível'; end if;
 insert into public.relationships(teacher_id,student_id,display_name,objective,level,status)
 values(p_teacher,s.id,trim(p_name),left(coalesce(p_objective,''),500),left(coalesce(p_level,'Iniciante'),50),'active')
 on conflict(teacher_id,student_id) do update set status='active',ended_at=null
 returning id into rid;
 return rid;
end $$;

create or replace function public.resolve_student_login(p_cpf text)
returns text language sql stable security definer set search_path = '' as $$
 select u.email::text from private.students s join public.profiles p on p.id=s.account_id
 join auth.users u on u.id=p.id where public.cpf_valid(p_cpf)
 and s.cpf=regexp_replace(p_cpf,'\D','','g') and p.role='student' and u.email is not null;
$$;

-- Limite global persistido, independente de cabeçalhos de IP falsificáveis.
-- A aplicação deve falhar fechada caso esta função esteja indisponível.
create or replace function public.consume_student_login_attempt()
returns boolean language plpgsql security definer set search_path = '' as $$
declare allowed boolean;
begin
 insert into private.student_login_throttle(id,window_start,attempts) values(true,clock_timestamp(),1)
 on conflict(id) do update set
   attempts=case when private.student_login_throttle.window_start <= clock_timestamp()-interval '1 minute' then 1 else private.student_login_throttle.attempts+1 end,
   window_start=case when private.student_login_throttle.window_start <= clock_timestamp()-interval '1 minute' then clock_timestamp() else private.student_login_throttle.window_start end
 returning attempts <= 60 into allowed;
 return allowed;
end $$;
revoke all on function public.reserve_direct_student(uuid,text),public.finish_direct_student(uuid,uuid,uuid,text,text,text),public.resolve_student_login(text),public.consume_student_login_attempt() from public,anon,authenticated;
grant execute on function public.reserve_direct_student(uuid,text),public.finish_direct_student(uuid,uuid,uuid,text,text,text),public.resolve_student_login(text),public.consume_student_login_attempt() to service_role;
