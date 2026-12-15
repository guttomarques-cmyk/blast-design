-- BLAST DESIGN: vincular projetos operacionais ao Portal do Cliente
-- Migração aditiva: não recria tabelas nem apaga registros.
begin;

alter table public.bd_portal_projects
  add column if not exists operational_project_id text;

create index if not exists bd_portal_projects_operational_project_idx
  on public.bd_portal_projects(operational_project_id);

drop policy if exists "Clients can read shared operational records" on public.bd_operational_records;
create policy "Clients can read shared operational records"
  on public.bd_operational_records
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.bd_portal_projects pr
      where pr.operational_project_id = coalesce(bd_operational_records.project_id, bd_operational_records.id)
        and public.bd_can_view_project(pr.id)
    )
  );

commit;
