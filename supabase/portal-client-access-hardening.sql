-- Fase 6: isolamento do Portal do Cliente.
-- Executar somente após aprovação do responsável e backup verificado.
-- Nenhum registro, arquivo ou tabela é excluído. A antiga leitura compartilhada
-- de registros brutos é substituída por um resumo autorizado no servidor.
begin;
set local lock_timeout = '5s';

create or replace function public.bd_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.bd_profiles p
    where p.user_id = (select auth.uid())
      and p.role = 'admin'
      and p.active = true
  );
$function$;
revoke all on function public.bd_is_admin() from public, anon;
grant execute on function public.bd_is_admin() to authenticated;

alter table public.bd_companies enable row level security;
alter table public.bd_profiles enable row level security;
alter table public.bd_portal_projects enable row level security;
alter table public.bd_project_access enable row level security;
alter table public.bd_project_files enable row level security;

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
    join public.bd_companies c on c.id = pr.company_id
    where a.project_id = project_uuid
      and a.user_id = (select auth.uid())
      and a.can_view = true
      and p.active = true
      and p.role = 'client'
      and pr.published = true
      and pr.company_id = p.company_id
      and c.active = true
  );
$function$;
revoke all on function public.bd_can_view_project(uuid) from public, anon;
grant execute on function public.bd_can_view_project(uuid) to authenticated;

drop policy if exists bd_companies_client_read on public.bd_companies;
create policy bd_companies_client_read on public.bd_companies
  for select to authenticated using (
    active = true and exists (
      select 1 from public.bd_profiles p
      where p.user_id = (select auth.uid()) and p.company_id = bd_companies.id
        and p.active = true and p.role = 'client'
    )
  );

drop policy if exists bd_access_self_read on public.bd_project_access;
create policy bd_access_self_read on public.bd_project_access
  for select to authenticated using (
    user_id = (select auth.uid()) and can_view = true
    and public.bd_can_view_project(project_id)
  );

-- O usuário cliente recebe somente contagens e data do último registro,
-- nunca o payload, documentos pessoais, fotos ou dados técnicos internos.
create or replace function public.bd_client_operational_summary(project_uuid uuid)
returns table(module text, record_count bigint, last_recorded_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $function$
  select r.module, count(*) as record_count, max(r.created_at) as last_recorded_at
  from public.bd_portal_projects pr
  join public.bd_companies c on c.id = pr.company_id and c.active = true
  join public.bd_project_access a on a.project_id = pr.id
  join public.bd_profiles p on p.user_id = a.user_id
  join public.bd_operational_records base
    on base.id = pr.operational_project_id and base.module = 'Projetos'
  join public.bd_operational_records r
    on r.project_id = base.id and r.owner_id = base.owner_id
  where pr.id = project_uuid
    and pr.published = true
    and a.user_id = (select auth.uid())
    and a.can_view = true
    and p.active = true
    and p.role = 'client'
    and p.company_id = pr.company_id
    and r.id <> base.id
    and r.module in ('Bancadas', 'Perfuração', 'Carregamento', 'Projeto Visual 2D e 3D')
    -- Um vínculo ambíguo entre empresas não disponibiliza o resumo.
    and not exists (
      select 1 from public.bd_portal_projects other
      where other.operational_project_id = pr.operational_project_id
        and other.company_id <> pr.company_id
    )
  group by r.module
  order by r.module;
$function$;
revoke all on function public.bd_client_operational_summary(uuid) from public, anon;
grant execute on function public.bd_client_operational_summary(uuid) to authenticated;

-- Regras restritas a administradores ativos para os próprios dados internos.
alter table public.bd_operational_records enable row level security;
drop policy if exists "Clients can read shared operational records" on public.bd_operational_records;
drop policy if exists "Users can read their own operational records" on public.bd_operational_records;
create policy "Users can read their own operational records" on public.bd_operational_records
  for select to authenticated using (auth.uid() = owner_id and public.bd_is_admin());
drop policy if exists "Users can insert their own operational records" on public.bd_operational_records;
create policy "Users can insert their own operational records" on public.bd_operational_records
  for insert to authenticated with check (auth.uid() = owner_id and public.bd_is_admin());
drop policy if exists "Users can update their own operational records" on public.bd_operational_records;
create policy "Users can update their own operational records" on public.bd_operational_records
  for update to authenticated using (auth.uid() = owner_id and public.bd_is_admin())
  with check (auth.uid() = owner_id and public.bd_is_admin());
drop policy if exists "Users can delete their own operational records" on public.bd_operational_records;
create policy "Users can delete their own operational records" on public.bd_operational_records
  for delete to authenticated using (auth.uid() = owner_id and public.bd_is_admin());

-- Preservar a política administrativa existente. O download do cliente exige
-- projeto publicado, empresa ativa, autorização individual e arquivo liberado.
drop policy if exists bd_storage_client_read on storage.objects;
create policy bd_storage_client_read
  on storage.objects for select to authenticated
  using (
    bucket_id = 'bd-client-files'
    and exists (
      select 1 from public.bd_project_files f
      join public.bd_portal_projects pr on pr.id = f.project_id
      join public.bd_project_access a on a.project_id = pr.id
      join public.bd_profiles p on p.user_id = a.user_id
      join public.bd_companies c on c.id = pr.company_id
      where f.storage_path = storage.objects.name
        and f.project_id::text = lower((storage.foldername(storage.objects.name))[1])
        and f.downloadable = true
        and pr.allow_downloads = true
        and pr.published = true
        and a.user_id = (select auth.uid())
        and a.can_view = true
        and a.can_download = true
        and p.active = true
        and p.role = 'client'
        and p.company_id = pr.company_id
        and c.active = true
    )
  );
-- O bucket existente permanece privado; abortar se a verificação falhar.
do $check$
begin
  if not exists (
    select 1 from pg_catalog.pg_class t
    join pg_catalog.pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'storage' and t.relname = 'objects' and t.relrowsecurity
  ) then
    raise exception 'RLS de Storage precisa estar ativa.';
  end if;
  if not exists (
    select 1 from storage.buckets b
    where b.id = 'bd-client-files' and b.public = false
  ) then
    raise exception 'O bucket bd-client-files precisa existir e estar privado.';
  end if;
end;
$check$;
commit;
