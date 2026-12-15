-- Foto reprocessada em WebP, armazenada no banco privado e limitada a 512 KiB.
create table if not exists private.student_photos (
 account_id uuid primary key references public.profiles(id) on delete cascade,
 image bytea not null check(octet_length(image) between 12 and 524288),
 updated_at timestamptz not null default now()
);
alter table private.student_photos enable row level security;
revoke all on private.student_photos from public,anon,authenticated;
create or replace function public.student_photo_metadata() returns timestamptz
language sql stable security definer set search_path='' as $$
 select f.updated_at from private.student_photos f join public.profiles p on p.id=f.account_id
 where p.id=auth.uid() and p.role='student' and p.blocked_at is null;
$$;
create or replace function public.student_photo_access(p_user uuid,p_action text,p_base64 text default null)
returns text language plpgsql security definer set search_path='' as $$
declare image_data bytea; result text;
begin
 if not exists(select 1 from public.profiles where id=p_user and role='student' and blocked_at is null) then raise exception 'Acesso negado'; end if;
 if p_action='read' then
  select encode(image,'base64') into result from private.student_photos where account_id=p_user; return result;
 elsif p_action='delete' then
  delete from private.student_photos where account_id=p_user; return null;
 elsif p_action='save' then
  if p_base64 is null or length(p_base64)>700000 then raise exception 'Imagem inválida'; end if;
  image_data:=decode(p_base64,'base64');
  if octet_length(image_data) not between 12 and 524288 or substring(image_data from 1 for 4)<>decode('52494646','hex') or substring(image_data from 9 for 4)<>decode('57454250','hex') then raise exception 'Imagem inválida'; end if;
  insert into private.student_photos(account_id,image) values(p_user,image_data)
  on conflict(account_id) do update set image=excluded.image,updated_at=clock_timestamp(); return null;
 end if;
 raise exception 'Ação inválida';
end $$;
revoke all on function public.student_photo_metadata(),public.student_photo_access(uuid,text,text) from public,anon,authenticated;
grant execute on function public.student_photo_metadata() to authenticated;
grant execute on function public.student_photo_access(uuid,text,text) to service_role;
