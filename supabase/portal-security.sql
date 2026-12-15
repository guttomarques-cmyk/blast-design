-- BLAST DESIGN: ajuste de segurança do Portal do Cliente
-- IMPORTANTE: as cinco tabelas já existem no projeto Supabase.
-- Este script NÃO cria, apaga ou altera tabelas nem remove registros.
-- Revisa funções e reaplica as políticas existentes com os nomes atuais.

begin;

create or replace function public.bd_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.bd_profiles p
    where p.user_id = (select auth.uid())
      and p.role = 'admin'
      and p.active = true
  );
$function$;

create or replace function public.bd_can_view_project(project_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.bd_is_admin() or exists (
    select 1
    from public.bd_project_access a
    join public.bd_profiles p on p.user_id = a.user_id
    join public.bd_portal_projects pr on pr.id = a.project_id
    where a.project_id = project_uuid
      and a.user_id = (select auth.uid())
      and a.can_view = true
      and p.active = true
      and p.role = 'client'
      and pr.published = true
      and pr.company_id = p.company_id
  );
$function$;

revoke all on function public.bd_is_admin() from public;
revoke all on function public.bd_can_view_project(uuid) from public;
grant execute on function public.bd_is_admin() to authenticated;
grant execute on function public.bd_can_view_project(uuid) to authenticated;

alter table public.bd_companies enable row level security;
alter table public.bd_profiles enable row level security;
alter table public.bd_portal_projects enable row level security;
alter table public.bd_project_access enable row level security;
alter table public.bd_project_files enable row level security;

drop policy if exists bd_companies_admin on public.bd_companies;
create policy bd_companies_admin on public.bd_companies
for all to authenticated
using (public.bd_is_admin())
with check (public.bd_is_admin());

drop policy if exists bd_companies_client_read on public.bd_companies;
create policy bd_companies_client_read on public.bd_companies
for select to authenticated
using (exists (
  select 1 from public.bd_profiles p
  where p.user_id = (select auth.uid())
    and p.company_id = bd_companies.id
    and p.active = true
));

drop policy if exists bd_profiles_admin on public.bd_profiles;
create policy bd_profiles_admin on public.bd_profiles
for all to authenticated
using (public.bd_is_admin())
with check (public.bd_is_admin());

drop policy if exists bd_profiles_self_read on public.bd_profiles;
create policy bd_profiles_self_read on public.bd_profiles
for select to authenticated
using (user_id = (select auth.uid()) and active = true);

drop policy if exists bd_projects_admin on public.bd_portal_projects;
create policy bd_projects_admin on public.bd_portal_projects
for all to authenticated
using (public.bd_is_admin())
with check (public.bd_is_admin());

drop policy if exists bd_projects_client_read on public.bd_portal_projects;
create policy bd_projects_client_read on public.bd_portal_projects
for select to authenticated
using (public.bd_can_view_project(id));

drop policy if exists bd_access_admin on public.bd_project_access;
create policy bd_access_admin on public.bd_project_access
for all to authenticated
using (public.bd_is_admin())
with check (public.bd_is_admin());

drop policy if exists bd_access_self_read on public.bd_project_access;
create policy bd_access_self_read on public.bd_project_access
for select to authenticated
using (user_id = (select auth.uid()) and can_view = true);

drop policy if exists bd_files_admin on public.bd_project_files;
create policy bd_files_admin on public.bd_project_files
for all to authenticated
using (public.bd_is_admin())
with check (public.bd_is_admin());

drop policy if exists bd_files_client_read on public.bd_project_files;
create policy bd_files_client_read on public.bd_project_files
for select to authenticated
using (public.bd_can_view_project(project_id));

insert into storage.buckets (id, name, public)
values ('bd-client-files', 'bd-client-files', false)
on conflict (id) do update set public = false;

drop policy if exists bd_storage_admin_manage on storage.objects;
create policy bd_storage_admin_manage on storage.objects
for all to authenticated
using (bucket_id = 'bd-client-files' and public.bd_is_admin())
with check (bucket_id = 'bd-client-files' and public.bd_is_admin());

drop policy if exists bd_storage_client_read on storage.objects;
create policy bd_storage_client_read on storage.objects
for select to authenticated
using (
  bucket_id = 'bd-client-files'
  and exists (
    select 1
    from public.bd_project_files f
    join public.bd_portal_projects pr on pr.id = f.project_id
    join public.bd_project_access a on a.project_id = f.project_id
    join public.bd_profiles p on p.user_id = a.user_id
    where f.storage_path = name
      and f.project_id = (storage.foldername(name))[1]::uuid
      and f.downloadable = true
      and pr.allow_downloads = true
      and pr.published = true
      and a.user_id = (select auth.uid())
      and a.can_view = true
      and a.can_download = true
      and p.active = true
      and p.role = 'client'
      and p.company_id = pr.company_id
  )
);

grant select, insert, update, delete on public.bd_companies,
  public.bd_profiles, public.bd_portal_projects,
  public.bd_project_access, public.bd_project_files to authenticated;

commit;
