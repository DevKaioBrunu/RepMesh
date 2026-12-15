-- O acompanhamento permanece associado ao mesmo professor e ao mesmo aluno.
create or replace function public.admin_list_relationships()
returns table(id uuid, teacher_id uuid, teacher_name text, display_name text, objective text, level text, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
 if not public.is_admin() then raise exception 'Acesso negado'; end if;
 return query select r.id,r.teacher_id,p.name,r.display_name,r.objective,r.level,r.status
 from public.relationships r join public.profiles p on p.id=r.teacher_id
 order by p.name,r.display_name,r.id;
end $$;
create or replace function public.admin_update_relationship(p_id uuid,p_name text,p_objective text,p_level text,p_end boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if not public.is_admin() then raise exception 'Acesso negado'; end if;
 if p_name is null or length(trim(p_name)) not between 2 and 100 or p_end is null then raise exception 'Dados inválidos'; end if;
 update public.relationships set display_name=trim(p_name),objective=left(coalesce(p_objective,''),500),level=left(coalesce(p_level,''),50),
 status=case when p_end then 'ended' else status end,ended_at=case when p_end then coalesce(ended_at,now()) else ended_at end
 where id=p_id and status<>'ended';
 if not found then raise exception 'Acompanhamento indisponível'; end if;
 if p_end then
   update public.invitations set status='revoked' where relationship_id=p_id and status='pending';
   update public.sessions set status='completed',completed_at=now(),rest_ends_at=null where relationship_id=p_id and status='in_progress';
 end if;
end $$;
revoke all on function public.admin_list_relationships(),public.admin_update_relationship(uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.admin_list_relationships(),public.admin_update_relationship(uuid,text,text,text,boolean) to authenticated;
