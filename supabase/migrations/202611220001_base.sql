create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.sheets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  filename text not null check (char_length(filename) between 1 and 255),
  storage_path text not null unique,
  page_count integer check (page_count > 0),
  created_at timestamptz not null default now()
);
create index if not exists sheets_project_id_idx on public.sheets(project_id);
alter table public.projects enable row level security;
alter table public.sheets enable row level security;
revoke all on public.projects, public.sheets from anon, authenticated;
grant select, insert, update, delete on public.projects, public.sheets to service_role;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('drawings', 'drawings', false, 10485760, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
