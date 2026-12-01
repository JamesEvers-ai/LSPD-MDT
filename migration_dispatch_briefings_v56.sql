-- LSPD v56: Leitstellen-Briefing / Wichtige Informationen
begin;

create table if not exists public.fib_dispatch_briefings (
 id text primary key,
 title text not null,
 description text not null default '',
 status text not null default 'active' check (status in ('active','draft','archived')),
 metadata jsonb not null default '{}'::jsonb,
 created_by text not null,
 created_by_name text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create index if not exists fib_dispatch_briefings_updated_idx
 on public.fib_dispatch_briefings(updated_at desc, created_at desc, id);

alter table public.fib_dispatch_briefings enable row level security;
revoke all on public.fib_dispatch_briefings from public, anon, authenticated;
revoke all on public.fib_dispatch_briefings from service_role;
grant select, insert, update, delete on public.fib_dispatch_briefings to service_role;

insert into public.permissions(id,key,name,label,description,category) values
 ('P_LSPD_DISPATCH_BRIEFING_MANAGE','dispatch.briefing.manage','Leitstellenbriefing verwalten','Leitstellenbriefing verwalten','Wichtige Informationen in der Leitstelle erstellen und bearbeiten','Department')
on conflict (key) do update
 set name=excluded.name,
     label=excluded.label,
     description=excluded.description,
     category=excluded.category;

commit;
notify pgrst, 'reload schema';
