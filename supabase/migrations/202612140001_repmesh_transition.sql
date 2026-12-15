-- Transição reversível até a conversão das contas pelo Auth Admin.
-- Tanto a reserva quanto a conclusão verificam o par inteiro, inclusive
-- quando uma conta foi criada antes de uma interrupção do cadastro.
create function private.direct_student_candidate(p_student uuid, p_linked uuid)
returns uuid language plpgsql stable set search_path = '' as $$
declare candidate uuid; u record;
begin
  for u in
    select a.id, a.email, a.raw_app_meta_data as meta, p.role
    from auth.users a left join public.profiles p on p.id = a.id
    where a.email in (p_student::text || '@student.gymsheet.invalid',
                      p_student::text || '@student.repmesh.invalid')
  loop
    if candidate is not null or u.role is distinct from 'student'
       or (p_linked is not null and p_linked <> u.id)
       or exists (select 1 from private.students where account_id = u.id and id <> p_student)
       or not coalesce((
         (u.email = p_student::text || '@student.gymsheet.invalid'
          and u.meta->>'gymsheet_student_id' = p_student::text and not u.meta ? 'repmesh_student_id')
         or
         (u.email = p_student::text || '@student.repmesh.invalid'
          and u.meta->>'repmesh_student_id' = p_student::text and not u.meta ? 'gymsheet_student_id')
       ), false) then
      raise exception 'Identidade interna inconsistente';
    end if;
    candidate := u.id;
  end loop;
  return candidate;
end $$;
revoke all on function private.direct_student_candidate(uuid,uuid) from public, anon, authenticated;

create or replace function public.reserve_direct_student(p_teacher uuid, p_cpf text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s private.students; candidate uuid;
begin
  if not exists (select 1 from public.profiles where id=p_teacher and role='teacher' and blocked_at is null) then
    raise exception 'Acesso negado';
  end if;
  if not public.cpf_valid(p_cpf) then raise exception 'CPF inválido'; end if;
  insert into private.students(cpf) values(regexp_replace(p_cpf,'\D','','g'))
    on conflict(cpf) do update set cpf=excluded.cpf returning * into s;
  if s.deleted_at is not null then raise exception 'Aluno indisponível'; end if;
  candidate := private.direct_student_candidate(s.id, s.account_id);
  return jsonb_build_object('student_id',s.id,'account_id',s.account_id,'candidate_id',candidate);
end $$;

create or replace function public.finish_direct_student(p_teacher uuid,p_student uuid,p_account uuid,p_name text,p_objective text,p_level text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare s private.students; rid uuid; candidate uuid;
begin
  if not exists (select 1 from public.profiles where id=p_teacher and role='teacher' and blocked_at is null) then
    raise exception 'Acesso negado';
  end if;
  if length(trim(p_name)) not between 2 and 100 then raise exception 'Nome inválido'; end if;
  select * into s from private.students where id=p_student for update;
  if s.id is null or s.deleted_at is not null then raise exception 'Cadastro indisponível'; end if;
  candidate := private.direct_student_candidate(s.id, s.account_id);
  if s.account_id is not null then
    -- Preserva contas vinculadas por e-mail pessoal antes do acesso direto.
    p_account := s.account_id;
  elsif candidate is null or candidate is distinct from p_account then
    raise exception 'Conta indisponível';
  else
    update private.students set account_id=p_account where id=s.id;
  end if;
  if not exists (select 1 from public.profiles where id=p_account and role='student') then
    raise exception 'Conta indisponível';
  end if;
  insert into public.relationships(teacher_id,student_id,display_name,objective,level,status)
    values(p_teacher,s.id,trim(p_name),left(coalesce(p_objective,''),500),left(coalesce(p_level,'Iniciante'),50),'active')
    on conflict(teacher_id,student_id) do update set status='active',ended_at=null
    returning id into rid;
  return rid;
end $$;
revoke all on function public.reserve_direct_student(uuid,text), public.finish_direct_student(uuid,uuid,uuid,text,text,text)
  from public, anon, authenticated;
grant execute on function public.reserve_direct_student(uuid,text), public.finish_direct_student(uuid,uuid,uuid,text,text,text)
  to service_role;

-- Inventário temporário restrito ao servidor. Falha antes de devolver o lote
-- se houver chaves órfãs, endereços divergentes ou duas contas para a reserva.
create function public.repmesh_identity_batch()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare item record; batch jsonb := '[]';
begin
  for item in
    select u.id, s.id as student_id, s.account_id
    from auth.users u left join private.students s
      on s.id::text = u.raw_app_meta_data->>'gymsheet_student_id'
    where lower(u.email) like '%@student.gymsheet.invalid'
       or u.raw_app_meta_data ? 'gymsheet_student_id'
  loop
    if item.student_id is null or private.direct_student_candidate(item.student_id, item.account_id) is distinct from item.id then
      raise exception 'Revise as contas de aluno antes de migrar';
    end if;
    batch := batch || jsonb_build_object('id',item.id,'student',item.student_id,'linked',item.account_id is not null);
  end loop;
  return batch;
end $$;
revoke all on function public.repmesh_identity_batch() from public, anon, authenticated;
grant execute on function public.repmesh_identity_batch() to service_role;
