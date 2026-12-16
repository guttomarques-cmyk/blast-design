-- BLAST DESIGN | Fundação multiempresa (aditiva)
-- Cria organizações e vínculos de usuários e permite registros operacionais
-- compartilhados dentro da organização.
-- Não apaga dados, não reescreve as políticas RLS atuais e não altera o Portal do Cliente.
-- A migração é aditiva e pode ser executada novamente.

create table if not exists public.bd_organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 160),
  legal_name text,
  document text,
  status text not null default 'active' check (status in ('active','suspended')),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bd_organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.bd_organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'technician'
    check (role in ('owner','admin','engineer','supervisor','technician','viewer')),
  status text not null default 'active'
    check (status in ('active','invited','disabled')),
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create index if not exists bd_organization_members_user_idx
  on public.bd_organization_members(user_id, status, organization_id);

alter table public.bd_operational_records
  add column if not exists organization_id uuid
  references public.bd_organizations(id) on delete set null;

create index if not exists bd_operational_records_org_module_idx
  on public.bd_operational_records(organization_id, module, created_at);

create or replace function public.bd_is_organization_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
      from public.bd_organization_members m
     where m.organization_id = p_organization_id
       and m.user_id = auth.uid()
       and m.status = 'active'
  );
$$;

create or replace function public.bd_is_organization_admin(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
      from public.bd_organization_members m
     where m.organization_id = p_organization_id
       and m.user_id = auth.uid()
       and m.status = 'active'
       and m.role in ('owner','admin')
  );
$$;

revoke all on function public.bd_is_organization_member(uuid) from public;
revoke all on function public.bd_is_organization_admin(uuid) from public;
grant execute on function public.bd_is_organization_member(uuid) to authenticated;
grant execute on function public.bd_is_organization_admin(uuid) to authenticated;

create or replace function public.bd_add_organization_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.bd_organization_members
    (organization_id, user_id, role, status)
  values
    (new.id, new.owner_user_id, 'owner', 'active')
  on conflict (organization_id, user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists bd_organization_owner_membership on public.bd_organizations;
create trigger bd_organization_owner_membership
after insert on public.bd_organizations
for each row execute function public.bd_add_organization_owner_membership();

alter table public.bd_organizations enable row level security;
alter table public.bd_organization_members enable row level security;

-- Políticas novas nas tabelas novas. As políticas existentes permanecem intactas.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_organizations' and policyname='bd_org_select_members') then
    create policy bd_org_select_members on public.bd_organizations
      for select to authenticated
      using (public.bd_is_organization_member(id));
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_organizations' and policyname='bd_org_insert_owner') then
    create policy bd_org_insert_owner on public.bd_organizations
      for insert to authenticated
      with check (owner_user_id = auth.uid());
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_organizations' and policyname='bd_org_update_admin') then
    create policy bd_org_update_admin on public.bd_organizations
      for update to authenticated
      using (public.bd_is_organization_admin(id))
      with check (public.bd_is_organization_admin(id));
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_organization_members' and policyname='bd_org_members_select_self_or_admin') then
    create policy bd_org_members_select_self_or_admin on public.bd_organization_members
      for select to authenticated
      using (user_id = auth.uid() or public.bd_is_organization_admin(organization_id));
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_organization_members' and policyname='bd_org_members_insert_admin') then
    create policy bd_org_members_insert_admin on public.bd_organization_members
      for insert to authenticated
      with check (public.bd_is_organization_admin(organization_id));
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_organization_members' and policyname='bd_org_members_update_admin') then
    create policy bd_org_members_update_admin on public.bd_organization_members
      for update to authenticated
      using (public.bd_is_organization_admin(organization_id))
      with check (public.bd_is_organization_admin(organization_id));
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_operational_records' and policyname='bd_records_select_org_members') then
    create policy bd_records_select_org_members on public.bd_operational_records
      for select to authenticated
      using (organization_id is not null and public.bd_is_organization_member(organization_id));
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_operational_records' and policyname='bd_records_insert_org_members') then
    create policy bd_records_insert_org_members on public.bd_operational_records
      for insert to authenticated
      with check (
        owner_id = auth.uid()
        and (organization_id is null or public.bd_is_organization_member(organization_id))
      );
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_operational_records' and policyname='bd_records_update_org_members') then
    create policy bd_records_update_org_members on public.bd_operational_records
      for update to authenticated
      using (
        owner_id = auth.uid()
        or (organization_id is not null and public.bd_is_organization_member(organization_id))
      )
      with check (
        owner_id = auth.uid()
        and (organization_id is null or public.bd_is_organization_member(organization_id))
      );
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_operational_records' and policyname='bd_records_delete_org_owner_or_admin') then
    create policy bd_records_delete_org_owner_or_admin on public.bd_operational_records
      for delete to authenticated
      using (
        owner_id = auth.uid()
        or (organization_id is not null and public.bd_is_organization_admin(organization_id))
      );
  end if;
end
$$;

grant select, insert, update on public.bd_organizations to authenticated;
grant select, insert, update on public.bd_organization_members to authenticated;

-- Restrições de escopo ANDam com as políticas permissivas já existentes.
-- Isso impede que uma política antiga baseada somente em owner_id permita
-- inserir ou alterar registros vinculados a uma organização da qual o usuário
-- não participa.
do $
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_operational_records' and policyname='bd_records_scope_select_restrict') then
    create policy bd_records_scope_select_restrict
      on public.bd_operational_records as restrictive
      for select to authenticated
      using (organization_id is null or public.bd_is_organization_member(organization_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_operational_records' and policyname='bd_records_scope_insert_restrict') then
    create policy bd_records_scope_insert_restrict
      on public.bd_operational_records as restrictive
      for insert to authenticated
      with check (organization_id is null or public.bd_is_organization_member(organization_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_operational_records' and policyname='bd_records_scope_update_restrict') then
    create policy bd_records_scope_update_restrict
      on public.bd_operational_records as restrictive
      for update to authenticated
      using (organization_id is null or public.bd_is_organization_member(organization_id))
      with check (organization_id is null or public.bd_is_organization_member(organization_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_operational_records' and policyname='bd_records_scope_delete_restrict') then
    create policy bd_records_scope_delete_restrict
      on public.bd_operational_records as restrictive
      for delete to authenticated
      using (organization_id is null or public.bd_is_organization_member(organization_id));
  end if;
end
$$;

