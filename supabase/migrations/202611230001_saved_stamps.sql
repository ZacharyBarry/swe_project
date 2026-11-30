-- Apply after supabase/setup.sql. Existing drawings are retained.
begin;
alter table public.sheets add column if not exists page_count integer check (page_count > 0);

create table if not exists public.stamp_types (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  icon text not null
);
insert into public.stamp_types (id, name, icon)
values ('00000000-0000-4000-8000-000000000101', 'Issue', 'issue')
on conflict (id) do nothing;

create table if not exists public.stamps (
  id uuid primary key,
  sheet_id uuid not null references public.sheets(id) on delete cascade,
  stamp_type_id uuid not null references public.stamp_types(id),
  page_number integer not null check (page_number >= 1),
  x_coordinate numeric(10,8) not null check (x_coordinate between 0 and 1),
  y_coordinate numeric(10,8) not null check (y_coordinate between 0 and 1),
  coordinate_space text not null check (coordinate_space = 'pdf-page-top-left-v1'),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists stamps_sheet_page_idx on public.stamps(sheet_id, page_number, created_at, id);
alter table public.stamp_types enable row level security;
alter table public.stamps enable row level security;
revoke all on public.stamp_types, public.stamps from anon, authenticated;
grant select on public.stamp_types to service_role;
grant select, insert, update, delete on public.stamps to service_role;
commit;
