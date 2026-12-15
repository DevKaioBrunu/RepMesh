-- Leitura administrativa usa as mesmas tabelas; as políticas anteriores continuam válidas para os demais perfis.
do $$ declare t text; begin
 foreach t in array array['profiles','relationships','exercises','plans','plan_versions','sessions','set_logs'] loop
 execute format('drop policy if exists admin_read on public.%I',t);
 execute format('create policy admin_read on public.%I for select to authenticated using (public.is_admin())',t);
 end loop;
end $$;
create or replace function public.admin_validate_draft(data jsonb,strict_mode boolean,p_teacher uuid) returns void language plpgsql set search_path = '' as $$
declare d jsonb; e jsonb; ids text[]:='{}'; dids text[]:='{}';
begin
 if jsonb_typeof(data->'title') is distinct from 'string' or exists(select 1 from unnest(array['objective','level','startDate','endDate','notes']) k where jsonb_typeof(data->k) is distinct from 'string') then raise exception 'Campos gerais da ficha inválidos'; end if;
 if jsonb_typeof(data)<>'object' or coalesce(length(trim(data->>'title')),0) not between 2 and 120 or jsonb_typeof(data->'divisions') is distinct from 'array' or jsonb_array_length(data->'divisions') not between 1 and 20 then raise exception 'Informe título e ao menos uma divisão (máximo 20).'; end if;
 if nullif(data->>'startDate','') is not null and nullif(data->>'endDate','') is not null and (data->>'endDate')::date < (data->>'startDate')::date then raise exception 'Vigência final anterior à inicial'; end if;
 for d in select * from jsonb_array_elements(data->'divisions') loop
 if d->>'id' is null then raise exception 'Identificador da divisão obrigatório'; end if;
 if jsonb_typeof(d->'name') is distinct from 'string' then raise exception 'Nome da divisão inválido'; end if;
 perform (d->>'id')::uuid;
 if d->>'id'=any(dids) then raise exception 'Divisão duplicada'; end if; dids:=array_append(dids,d->>'id');
 if coalesce(length(trim(d->>'name')),0) not between 1 and 100 or jsonb_typeof(d->'exercises') is distinct from 'array' or jsonb_array_length(d->'exercises')>80 then raise exception 'Confira nome e exercícios da divisão'; end if;
 if strict_mode and jsonb_array_length(d->'exercises')=0 then raise exception 'Inclua exercícios na divisão %', d->>'name'; end if;
 if jsonb_typeof(d->'days') is distinct from 'array' or exists(select 1 from jsonb_array_elements_text(d->'days') x where x::int not between 0 and 6) then raise exception 'Dias inválidos'; end if;
 for e in select * from jsonb_array_elements(d->'exercises') loop
 if e->>'id' is null then raise exception 'Identificador da prescrição obrigatório'; end if;
 if jsonb_typeof(e->'name') is distinct from 'string' or jsonb_typeof(e->'notes') is distinct from 'string' or exists(select 1 from unnest(array['sets','repsMin','repsMax','seconds','rest']) k where jsonb_typeof(e->k) is distinct from 'number') or jsonb_typeof(e->'load') is null or jsonb_typeof(e->'load') not in ('number','null') then raise exception 'Campos da prescrição inválidos'; end if;
 perform (e->>'id')::uuid;
 if e->>'id'=any(ids) then raise exception 'Prescrição duplicada'; end if; ids:=array_append(ids,e->>'id');
 if not exists(select 1 from public.exercises where id=(e->>'exerciseId')::uuid and (owner_id is null or owner_id=p_teacher)) then raise exception 'Exercício indisponível'; end if;
 if coalesce((e->>'sets')::int,0) not between 1 and 20 or coalesce(e->>'mode','') not in ('reps','time','bodyweight') or coalesce((e->>'rest')::int,-1) not between 0 and 3600 then raise exception 'Confira séries, tipo e descanso de %', e->>'name'; end if;
 if e->>'mode'='time' then
 if coalesce((e->>'seconds')::int,0) not between 1 and 86400 then raise exception 'Duração inválida em %', e->>'name'; end if;
 elsif coalesce((e->>'repsMin')::int,0) not between 1 and 1000 or coalesce((e->>'repsMax')::int,0) < (e->>'repsMin')::int or (e->>'repsMax')::int>1000 then raise exception 'Repetições inválidas em %', e->>'name'; end if;
 if nullif(e->>'load','') is not null and (e->>'load')::numeric not between 0 and 10000 then raise exception 'Carga inválida'; end if;
 end loop; end loop;
end $$;

revoke all on function public.admin_validate_draft(jsonb,boolean,uuid) from public,anon,authenticated;
create function public.admin_save_plan(p_id uuid,p_relationship uuid,p_template boolean,p_draft jsonb,p_revision int default 0)
returns public.plans language plpgsql security definer set search_path = '' as $$
declare p public.plans; result public.plans;
begin
 if not public.is_admin() then raise exception 'Acesso negado'; end if;
 perform pg_advisory_xact_lock(820140);
 select * into p from public.plans where id=p_id and not archived for update;
 if p.id is null or p.is_template is distinct from p_template or p.relationship_id is distinct from p_relationship then raise exception 'Ficha indisponível'; end if;
 if not p.is_template and not exists(select 1 from public.relationships r where r.id=p.relationship_id and r.teacher_id=p.teacher_id and r.status<>'ended') then raise exception 'Acompanhamento indisponível'; end if;
 perform public.admin_validate_draft(p_draft,false,p.teacher_id);
 update public.plans set draft=p_draft,revision=revision+1,updated_at=now() where id=p_id and revision=p_revision returning * into result;
 if result.id is null then raise exception 'A ficha mudou em outra janela. Reabra antes de salvar.'; end if;
 return result;
end $$;
create function public.admin_publish_plan(p_id uuid,p_revision int) returns uuid language plpgsql security definer set search_path = '' as $$
declare p public.plans; vid uuid; snap jsonb; divs jsonb:='[]'; d jsonb; es jsonb; e jsonb; ex public.exercises;
begin
 if not public.is_admin() then raise exception 'Acesso negado'; end if;
 perform pg_advisory_xact_lock(820140);
 select * into p from public.plans where id=p_id and not archived and not is_template for update;
 if p.id is null or not exists(select 1 from public.relationships r where r.id=p.relationship_id and r.teacher_id=p.teacher_id and r.status<>'ended') then raise exception 'Ficha indisponível'; end if;
 if p.revision<>p_revision then raise exception 'Salve e reabra a versão atual antes de publicar'; end if;
 perform public.admin_validate_draft(p.draft,true,p.teacher_id);
 -- Repetir publicação sem alterar rascunho é idempotente.
 if exists(select 1 from public.plan_versions where id=p.published_version_id and snapshot->>'draftRevision'=p.revision::text) then return p.published_version_id; end if;
 for d in select * from jsonb_array_elements(p.draft->'divisions') loop
 es:='[]';
 for e in select * from jsonb_array_elements(d->'exercises') loop
 select * into ex from public.exercises where id=(e->>'exerciseId')::uuid;
 es:=es || jsonb_build_array(e || jsonb_build_object('name',ex.name,'instructions',ex.instructions,'equipment',ex.equipment,'muscle',ex.muscle,'mediaUrl',ex.media_url));
 end loop;
 divs:=divs || jsonb_build_array(d || jsonb_build_object('exercises',es));
 end loop;
 snap:=p.draft || jsonb_build_object('divisions',divs,'draftRevision',p.revision);
 insert into public.plan_versions(plan_id,number,snapshot) values(p.id,coalesce((select max(number)+1 from public.plan_versions where plan_id=p.id),1),snap) returning id into vid;
 update public.plans set published_version_id=vid,updated_at=now() where id=p.id;
 return vid;
end $$;
revoke all on function public.admin_save_plan(uuid,uuid,boolean,jsonb,int),public.admin_publish_plan(uuid,int) from public,anon,authenticated;
grant execute on function public.admin_save_plan(uuid,uuid,boolean,jsonb,int),public.admin_publish_plan(uuid,int) to authenticated;
