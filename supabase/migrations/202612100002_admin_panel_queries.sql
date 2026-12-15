-- Consultas mínimas para o painel; as funções anteriores permanecem disponíveis na transição.
create extension if not exists unaccent with schema extensions;

create function public.admin_search_teachers(p_search text, p_status text, p_page integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
 if not public.is_admin() then raise exception 'Acesso negado'; end if;
 if p_search is null or length(p_search)>100 or p_status is null or p_status not in ('all','active','blocked') or p_page is null or p_page not between 1 and 100000 then raise exception 'Parâmetros inválidos'; end if;
 with filtered as (
  select p.id,p.name,u.email::text as email,p.blocked_at
  from public.profiles p join auth.users u on u.id=p.id
  where p.role='teacher'
   and (p_status='all' or (p_status='active' and p.blocked_at is null) or (p_status='blocked' and p.blocked_at is not null))
   and (strpos(lower(extensions.unaccent(p.name)),lower(extensions.unaccent(trim(p_search))))>0
     or strpos(lower(extensions.unaccent(coalesce(u.email::text,''))),lower(extensions.unaccent(trim(p_search))))>0)
 ), page as (select * from filtered order by name,id limit 20 offset ((p_page-1)*20))
 select jsonb_build_object('total',(select count(*) from filtered),'items',coalesce((select jsonb_agg(to_jsonb(page) order by name,id) from page),'[]'::jsonb)) into result;
 return result;
end $$;

create function public.admin_search_students(p_search text, p_page integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
 if not public.is_admin() then raise exception 'Acesso negado'; end if;
 if p_search is null or length(p_search)>100 or p_page is null or p_page not between 1 and 100000 then raise exception 'Parâmetros inválidos'; end if;
 with named as (
  select s.id,s.created_at,coalesce(p.name,(select r.display_name from public.relationships r where r.student_id=s.id order by r.created_at,r.id limit 1),'Aluno') as name
  from private.students s left join public.profiles p on p.id=s.account_id where s.deleted_at is null
 ), filtered as (
  select * from named where strpos(lower(extensions.unaccent(name)),lower(extensions.unaccent(trim(p_search))))>0
 ), page as (select * from filtered order by name,id limit 20 offset ((p_page-1)*20)), contextual as (
  select page.id,page.name,page.created_at,coalesce((select jsonb_agg(t.name order by t.name,t.id) from public.relationships r join public.profiles t on t.id=r.teacher_id where r.student_id=page.id and r.status in ('active','pending')),'[]'::jsonb) as teachers from page
 )
 select jsonb_build_object('total',(select count(*) from filtered),'items',coalesce((select jsonb_agg(to_jsonb(contextual) order by name,id) from contextual),'[]'::jsonb)) into result;
 return result;
end $$;

create function public.admin_panel_totals() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
 if not public.is_admin() then raise exception 'Acesso negado'; end if;
 return jsonb_build_object('active_teachers',(select count(*) from public.profiles where role='teacher' and blocked_at is null), 'blocked_teachers',(select count(*) from public.profiles where role='teacher' and blocked_at is not null), 'students',(select count(*) from private.students where deleted_at is null));
end $$;
revoke all on function public.admin_search_teachers(text,text,integer),public.admin_search_students(text,integer),public.admin_panel_totals() from public,anon,authenticated;
grant execute on function public.admin_search_teachers(text,text,integer),public.admin_search_students(text,integer),public.admin_panel_totals() to authenticated;
