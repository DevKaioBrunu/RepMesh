-- Em base não vazia, aplique 202612140001 e converta as identidades antes desta etapa.
do $$
begin
  if jsonb_array_length(public.repmesh_identity_batch()) > 0 then
    raise exception 'Há contas internas pendentes. Execute supabase/migrate-repmesh.mjs antes de prosseguir.';
  end if;
end $$;
drop function public.repmesh_identity_batch();

create or replace function private.direct_student_candidate(p_student uuid, p_linked uuid)
returns uuid language plpgsql stable set search_path = '' as $$
declare candidate uuid; u record;
begin
  for u in
    select a.id, a.raw_app_meta_data as meta, p.role
    from auth.users a left join public.profiles p on p.id = a.id
    where a.email = p_student::text || '@student.repmesh.invalid'
  loop
    if candidate is not null or u.role is distinct from 'student'
       or u.meta->>'repmesh_student_id' is distinct from p_student::text
       or (p_linked is not null and p_linked <> u.id)
       or exists (select 1 from private.students where account_id = u.id and id <> p_student) then
      raise exception 'Identidade interna inconsistente';
    end if;
    candidate := u.id;
  end loop;
  return candidate;
end $$;

-- Atualiza apenas a etiqueta do literal JSON da função já instalada.
-- O catálogo e a migração original permanecem intactos.
do $$
declare
  definition text := pg_get_functiondef('private.install_text_catalog_20261211()'::regprocedure);
begin
  if position('$gymsheet_catalog$' in definition) > 0 then
    execute replace(definition, '$gymsheet_catalog$', '$repmesh_catalog$');
  end if;
end $$;
