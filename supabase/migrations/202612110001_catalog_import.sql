-- Extensão compatível; o conteúdo do catálogo é carregado separadamente pelo operador.
alter table public.exercises
  add column category text,
  add column primary_focus text,
  add column modality text,
  add column original_name text,
  add column equipment_items text[] not null default '{}';

create table private.exercise_catalog_sources (
  source text not null check (length(trim(source)) between 1 and 100),
  external_id text not null check (length(trim(external_id)) between 1 and 160),
  exercise_id uuid not null references public.exercises(id) on delete restrict,
  managed boolean not null,
  rights_evidence text not null check (length(trim(rights_evidence)) between 1 and 1000),
  primary key (source, external_id)
);
revoke all on private.exercise_catalog_sources from public, anon, authenticated, service_role;

-- Operador de banco apenas. O lote inteiro falha atomicamente; nunca associa por nome.
create function private.import_exercise_catalog(p_rows jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  row_data jsonb; previous private.exercise_catalog_sources%rowtype;
  eid uuid; requested_id uuid; items text[]; created_count int := 0;
  updated_count int := 0; linked_count int := 0;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 5000 then
    raise exception 'O lote deve conter entre 1 e 5000 registros';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(820141);
  if exists(select 1 from jsonb_array_elements(p_rows) r group by r->>'source', r->>'external_id' having count(*) > 1) then
    raise exception 'Identificador de origem duplicado no lote';
  end if;
  for row_data in select value from jsonb_array_elements(p_rows) loop
    eid := null;
    if jsonb_typeof(row_data) is distinct from 'object'
      or coalesce(length(trim(row_data->>'source')),0) not between 1 and 100
      or coalesce(length(trim(row_data->>'external_id')),0) not between 1 and 160
      or coalesce(length(trim(row_data->>'rights_evidence')),0) not between 1 and 1000 then
      raise exception 'Origem, identificador e evidência de direitos são obrigatórios';
    end if;
    if row_data ?| array['media_url','media_url_2','photos','images'] then
      raise exception 'Importação de imagens ainda não está disponível';
    end if;
    requested_id := nullif(row_data->>'existing_exercise_id','')::uuid;
    select * into previous from private.exercise_catalog_sources
      where source=row_data->>'source' and external_id=row_data->>'external_id';
    if found then
      eid := previous.exercise_id;
      if requested_id is not null and requested_id <> eid then
        raise exception 'Identificador de origem já associado a outro exercício';
      end if;
      if not exists(select 1 from public.exercises where id=eid and owner_id is null) then
        raise exception 'Exercício associado indisponível';
      end if;
      if not previous.managed then
        linked_count := linked_count + 1;
        continue;
      end if;
    elsif requested_id is not null then
      if not exists(select 1 from public.exercises where id=requested_id and owner_id is null) then
        raise exception 'Associação só é permitida a um exercício global existente';
      end if;
      insert into private.exercise_catalog_sources(source,external_id,exercise_id,managed,rights_evidence)
        values(row_data->>'source',row_data->>'external_id',requested_id,false,row_data->>'rights_evidence');
      linked_count := linked_count + 1;
      continue;
    end if;
    if coalesce(length(trim(row_data->>'name')),0) not between 2 and 120
      or coalesce(length(trim(row_data->>'muscle')),0) not between 1 and 80
      or coalesce(length(trim(row_data->>'equipment')),0) not between 1 and 500
      or jsonb_typeof(row_data->'equipment_items') is distinct from 'array'
      or exists(select 1 from jsonb_array_elements(row_data->'equipment_items') item
                where jsonb_typeof(item) <> 'string' or length(trim(item #>> '{}')) not between 1 and 100) then
      raise exception 'Dados do exercício ou equipamentos inválidos';
    end if;
    select coalesce(array_agg(item order by ord), '{}') into items
      from jsonb_array_elements_text(row_data->'equipment_items') with ordinality t(item,ord);
    if eid is null then
      insert into public.exercises(name,muscle,secondary_muscles,equipment,instructions,category,primary_focus,modality,original_name,equipment_items)
      values (row_data->>'name',row_data->>'muscle',coalesce(row_data->>'secondary_muscles',''),row_data->>'equipment',coalesce(row_data->>'instructions',''),
              nullif(row_data->>'category',''),nullif(row_data->>'primary_focus',''),nullif(row_data->>'modality',''),nullif(row_data->>'original_name',''),items)
      returning id into eid;
      insert into private.exercise_catalog_sources(source,external_id,exercise_id,managed,rights_evidence)
        values(row_data->>'source',row_data->>'external_id',eid,true,row_data->>'rights_evidence');
      created_count := created_count + 1;
    else
      update public.exercises set name=row_data->>'name', muscle=row_data->>'muscle',
        secondary_muscles=coalesce(row_data->>'secondary_muscles',''),equipment=row_data->>'equipment',
        instructions=coalesce(row_data->>'instructions',''),category=nullif(row_data->>'category',''),
        primary_focus=nullif(row_data->>'primary_focus',''),modality=nullif(row_data->>'modality',''),
        original_name=nullif(row_data->>'original_name',''),equipment_items=items where id=eid and owner_id is null;
      update private.exercise_catalog_sources set rights_evidence=row_data->>'rights_evidence'
        where source=row_data->>'source' and external_id=row_data->>'external_id';
      updated_count := updated_count + 1;
    end if;
    eid := null;
  end loop;
  return jsonb_build_object('created',created_count,'updated',updated_count,'linked',linked_count);
end $$;
revoke all on function private.import_exercise_catalog(jsonb) from public, anon, authenticated, service_role;
