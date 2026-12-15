-- BLAST DESIGN: estrutura e políticas de segurança do Portal do Cliente
-- Execute no Supabase SQL Editor com uma conta proprietária do projeto.
-- O primeiro administrador deve ser cadastrado manualmente em bd_profiles
-- usando o UUID de um usuário já criado em Authentication > Users.

create table if not exists public.bd_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.bd_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'client' check (role in ('admin','client')),
  company_id uuid references public.bd_companies(id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.bd_portal_projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.bd_companies(id) on delete cascade,
  title text not null,
  description text not null default '',
  payload jsonb not null default '{}'::jsonb,
  allow_downloads boolean not null default false,
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.bd_project_access (
  project_id uuid not null references public.bd_portal_projects(id) on delete cascade,
  user_id uuid not null references public.bd_profiles(user_id) on delete cascade,
  can_view boolean not null default true,
  can_download boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (project_id,user_id)
);

create table if not exists public.bd_project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.bd_portal_projects(id) on delete cascade,
  label text not null,
  storage_path text not null unique,
  mime_type text not null default 'application/octet-stream',
  downloadable boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists bd_profiles_company_idx on public.bd_profiles(company_id);
create index if not exists bd_portal_projects_company_idx on public.bd_portal_projects(company_id,published);
create index if not exists bd_project_access_user_idx on public.bd_project_access(user_id,project_id);
create index if not exists bd_project_files_project_idx on public.bd_project_files(project_id);

create or replace function public.bd_is_portal_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.bd_profiles p
    where p.user_id = (select auth.uid())
      and p.role = 'admin'
      and p.active = true
  );
$$;

revoke all on function public.bd_is_portal_admin() from public;
grant execute on function public.bd_is_portal_admin() to authenticated;

alter table public.bd_companies enable row level security;
alter table public.bd_profiles enable row level security;
alter table public.bd_portal_projects enable row level security;
alter table public.bd_project_access enable row level security;
alter table public.bd_project_files enable row level security;

-- Empresas: administrador gerencia; cliente só consulta a própria empresa.
drop policy if exists "bd_companies_admin_all" on public.bd_companies;
create policy "bd_companies_admin_all" on public.bd_companies
for all to authenticated using (public.bd_is_portal_admin())
with check (public.bd_is_portal_admin());
drop policy if exists "bd_companies_client_read_own" on public.bd_companies;
create policy "bd_companies_client_read_own" on public.bd_companies
for select to authenticated using (
  exists (select 1 from public.bd_profiles p
          where p.user_id = (select auth.uid())
            and p.company_id = bd_companies.id and p.active = true)
);

-- Perfis: usuário lê o próprio perfil; somente administrador gerencia perfis.
drop policy if exists "bd_profiles_read_self_or_admin" on public.bd_profiles;
create policy "bd_profiles_read_self_or_admin" on public.bd_profiles
for select to authenticated using (
  user_id = (select auth.uid()) or public.bd_is_portal_admin()
);
drop policy if exists "bd_profiles_admin_all" on public.bd_profiles;
create policy "bd_profiles_admin_all" on public.bd_profiles
for all to authenticated using (public.bd_is_portal_admin())
with check (public.bd_is_portal_admin());

-- Projetos: administrador gerencia; cliente só vê projeto publicado e autorizado.
drop policy if exists "bd_portal_projects_admin_all" on public.bd_portal_projects;
create policy "bd_portal_projects_admin_all" on public.bd_portal_projects
for all to authenticated using (public.bd_is_portal_admin())
with check (public.bd_is_portal_admin());
drop policy if exists "bd_portal_projects_client_read_assigned" on public.bd_portal_projects;
create policy "bd_portal_projects_client_read_assigned" on public.bd_portal_projects
for select to authenticated using (
  published = true and exists (
    select 1 from public.bd_project_access a
    join public.bd_profiles p on p.user_id = a.user_id
    where a.project_id = bd_portal_projects.id
      and a.user_id = (select auth.uid())
      and a.can_view = true and p.active = true
      and p.company_id = bd_portal_projects.company_id
  )
);

-- Atribuições: administrador gerencia; cliente lê apenas a própria autorização.
drop policy if exists "bd_project_access_admin_all" on public.bd_project_access;
create policy "bd_project_access_admin_all" on public.bd_project_access
for all to authenticated using (public.bd_is_portal_admin())
with check (public.bd_is_portal_admin());
drop policy if exists "bd_project_access_client_read_self" on public.bd_project_access;
create policy "bd_project_access_client_read_self" on public.bd_project_access
for select to authenticated using (user_id = (select auth.uid()));

-- Arquivos: administrador gerencia; cliente lê arquivos de projetos liberados.
drop policy if exists "bd_project_files_admin_all" on public.bd_project_files;
create policy "bd_project_files_admin_all" on public.bd_project_files
for all to authenticated using (public.bd_is_portal_admin())
with check (public.bd_is_portal_admin());
drop policy if exists "bd_project_files_client_read_assigned" on public.bd_project_files;
create policy "bd_project_files_client_read_assigned" on public.bd_project_files
for select to authenticated using (
  exists (
    select 1 from public.bd_portal_projects pr
    join public.bd_project_access a on a.project_id = pr.id
    join public.bd_profiles p on p.user_id = a.user_id
    where pr.id = bd_project_files.project_id
      and pr.published = true
      and a.user_id = (select auth.uid()) and a.can_view = true
      and p.active = true and p.company_id = pr.company_id
  )
);

grant select, insert, update, delete on public.bd_companies,
  public.bd_profiles, public.bd_portal_projects,
  public.bd_project_access, public.bd_project_files to authenticated;

-- Bucket privado para documentos do portal.
insert into storage.buckets (id,name,public)
values ('bd-client-files','bd-client-files',false)
on conflict (id) do update set public = false;

drop policy if exists "bd_client_files_admin_insert" on storage.objects;
create policy "bd_client_files_admin_insert" on storage.objects
for insert to authenticated with check (
  bucket_id = 'bd-client-files' and public.bd_is_portal_admin()
);
drop policy if exists "bd_client_files_admin_select" on storage.objects;
create policy "bd_client_files_admin_select" on storage.objects
for select to authenticated using (
  bucket_id = 'bd-client-files' and public.bd_is_portal_admin()
);
drop policy if exists "bd_client_files_admin_delete" on storage.objects;
create policy "bd_client_files_admin_delete" on storage.objects
for delete to authenticated using (
  bucket_id = 'bd-client-files' and public.bd_is_portal_admin()
);
drop policy if exists "bd_client_files_client_read_assigned" on storage.objects;
create policy "bd_client_files_client_read_assigned" on storage.objects
for select to authenticated using (
  bucket_id = 'bd-client-files'
  and exists (
    select 1
    from public.bd_project_files f
    join public.bd_portal_projects pr on pr.id = f.project_id
    join public.bd_project_access a on a.project_id = pr.id
    join public.bd_profiles p on p.user_id = a.user_id
    where f.storage_path = storage.objects.name
      and a.user_id = (select auth.uid()) and a.can_view = true
      and pr.published = true and p.active = true
      and p.company_id = pr.company_id
  )
);
