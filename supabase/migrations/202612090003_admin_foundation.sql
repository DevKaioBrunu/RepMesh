-- Fundamentos administrativos. Não concede acesso adicional às tabelas nem
-- habilita operações administrativas enquanto o painel não estiver concluído.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('teacher', 'student', 'admin'));
alter table public.profiles add column if not exists blocked_at timestamptz;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and blocked_at is null
  );
$$;
revoke all on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;
