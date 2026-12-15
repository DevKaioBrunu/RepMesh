create extension if not exists unaccent with schema extensions;

-- SECURITY INVOKER mantém as políticas de acesso de public.exercises.
create function public.search_exercise_catalog(p_query text default '',p_muscle text default '',p_equipment text default '',p_scope text default '',p_modality text default '',p_page integer default 1)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare result jsonb;
begin
 if not public.actor_unblocked() or not public.is_teacher() then raise exception 'Acesso negado'; end if;
 if p_page is null or p_page not between 1 and 100000 or p_scope is null or p_scope not in ('','global','own')
    or p_query is null or length(p_query)>120 or p_muscle is null or length(p_muscle)>100
    or p_equipment is null or length(p_equipment)>100 or p_modality is null or length(p_modality)>100 then
   raise exception 'Filtros inválidos';
 end if;
 with visible as materialized (
   select * from public.exercises where not archived
 ), filtered as materialized (
   select * from visible e
   where (p_query='' or strpos(lower(extensions.unaccent(e.name || ' ' || coalesce(e.original_name,''))),lower(extensions.unaccent(p_query)))>0)
     and (p_muscle='' or e.muscle=p_muscle or e.category=p_muscle)
     and (p_equipment='' or p_equipment=any(e.equipment_items) or (cardinality(e.equipment_items)=0 and e.equipment=p_equipment))
     and (p_modality='' or e.modality=p_modality)
     and (p_scope='' or (p_scope='global' and e.owner_id is null) or (p_scope='own' and e.owner_id=auth.uid()))
 ), page_rows as (
   select * from filtered order by lower(extensions.unaccent(name)) collate "C", id limit 20 offset ((p_page-1)*20)
 )
 select jsonb_build_object(
   'items',coalesce((select jsonb_agg(to_jsonb(e) order by lower(extensions.unaccent(e.name)) collate "C",e.id) from page_rows e),'[]'::jsonb),
   'total',(select count(*) from filtered), 'page',p_page, 'pageSize',20,
   'muscles',coalesce((select jsonb_agg(value order by value) from (select distinct muscle as value from visible where muscle<>'' union select distinct category from visible where category is not null and category<>'') m),'[]'::jsonb),
   'equipment',coalesce((select jsonb_agg(value order by value) from (select distinct unnest(case when cardinality(equipment_items)>0 then equipment_items else array[equipment] end) as value from visible) q where value<>'') , '[]'::jsonb),
   'modalities',coalesce((select jsonb_agg(value order by value) from (select distinct modality as value from visible where modality is not null and modality<>'') m),'[]'::jsonb)
 ) into result;
 return result;
end $$;
revoke all on function public.search_exercise_catalog(text,text,text,text,text,integer) from public,anon;
grant execute on function public.search_exercise_catalog(text,text,text,text,text,integer) to authenticated;
