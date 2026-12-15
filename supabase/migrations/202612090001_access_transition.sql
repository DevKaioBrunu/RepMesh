-- Preparação da transição: propostas não ativam vínculos nem criam contas.
-- O primeiro registro conserva a classificação feita no momento do ensaio;
-- antes de uma ativação futura, validade e autorização devem ser reavaliadas.
create table if not exists private.access_transition_relationships (
  relationship_id uuid primary key references public.relationships(id) on delete cascade,
  student_id uuid not null references private.students(id),
  account_id uuid references public.profiles(id),
  proposal text not null check (proposal in ('propose_activation', 'teacher_confirmation')),
  assessed_at timestamptz not null default now()
);

create table if not exists private.access_transition_unlinked_accounts (
  account_id uuid primary key references public.profiles(id) on delete cascade,
  assessed_at timestamptz not null default now()
);

revoke all on private.access_transition_relationships, private.access_transition_unlinked_accounts
  from public, anon, authenticated;
alter table private.access_transition_relationships enable row level security;
alter table private.access_transition_unlinked_accounts enable row level security;

insert into private.access_transition_relationships (relationship_id, student_id, account_id, proposal)
select r.id, r.student_id, s.account_id,
       case when exists (
         select 1 from public.invitations i
         where i.relationship_id = r.id and i.status = 'pending' and i.expires_at > now()
       ) then 'propose_activation' else 'teacher_confirmation' end
from public.relationships r
join private.students s on s.id = r.student_id
where r.status = 'pending'
on conflict (relationship_id) do nothing;

insert into private.access_transition_unlinked_accounts (account_id)
select p.id from public.profiles p
where p.role = 'student'
  and not exists (
    select 1 from private.students s
    join public.relationships r on r.student_id = s.id
    where s.account_id = p.id
  )
on conflict (account_id) do nothing;
