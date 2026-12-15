-- CPF permanece entre banco e servidor; o professor informa somente o vínculo.
create or replace function public.transition_student_details(p_teacher uuid,p_relationship uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
 if not exists(select 1 from public.profiles where id=p_teacher and role='teacher' and blocked_at is null) then raise exception 'Acesso negado'; end if;
 select jsonb_build_object('name',r.display_name,'cpf',s.cpf,'objective',r.objective,'level',r.level)
 into result from public.relationships r join private.students s on s.id=r.student_id
 where r.id=p_relationship and r.teacher_id=p_teacher and r.status in ('pending','active') and s.deleted_at is null;
 if result is null then raise exception 'Acompanhamento indisponível'; end if;
 return result;
end $$;
create or replace function public.finish_pending_student(p_teacher uuid,p_relationship uuid,p_student uuid,p_account uuid,p_name text,p_objective text,p_level text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.relationships;
begin
 if not exists(select 1 from public.profiles where id=p_teacher and role='teacher' and blocked_at is null) then raise exception 'Acesso negado'; end if;
 select * into r from public.relationships where id=p_relationship and teacher_id=p_teacher and student_id=p_student for update;
 if r.id is null or r.status not in ('pending','active') then raise exception 'Acompanhamento indisponível'; end if;
 perform public.finish_direct_student(p_teacher,p_student,p_account,p_name,p_objective,p_level);
 update public.invitations set status='revoked' where relationship_id=r.id and status='pending';
 return r.id;
end $$;
revoke all on function public.transition_student_details(uuid,uuid),public.finish_pending_student(uuid,uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.transition_student_details(uuid,uuid),public.finish_pending_student(uuid,uuid,uuid,uuid,text,text,text) to service_role;
