-- BLAST DESIGN | Auditoria de segurança e equipe por organização
create table if not exists public.bd_organization_audit_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.bd_organizations(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists bd_org_audit_org_created_idx
  on public.bd_organization_audit_log(organization_id,created_at desc);

alter table public.bd_organization_audit_log enable row level security;
revoke all on public.bd_organization_audit_log from anon, authenticated;
grant select on public.bd_organization_audit_log to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
     where schemaname='public' and tablename='bd_organization_audit_log'
       and policyname='bd_org_audit_select_admin'
  ) then
    create policy bd_org_audit_select_admin
      on public.bd_organization_audit_log
      for select to authenticated
      using (public.bd_is_organization_admin(organization_id));
  end if;
end
$$;

create or replace function public.bd_log_organization_invitation_change()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_event text;
begin
  if tg_op='INSERT' then
    v_event:='invitation.created';
  elsif old.status is distinct from new.status then
    v_event:='invitation.'||new.status;
  else
    return new;
  end if;
  insert into public.bd_organization_audit_log
    (organization_id,actor_user_id,event_type,details)
  values
    (new.organization_id,auth.uid(),v_event,
     jsonb_build_object('email',new.email,'role',new.role,'invitation_id',new.id));
  return new;
end;
$$;

create or replace function public.bd_log_organization_member_change()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_event text;
  v_target uuid;
  v_org uuid;
  v_role text;
  v_status text;
begin
  if tg_op='INSERT' then
    v_event:='member.added';v_target:=new.user_id;v_org:=new.organization_id;v_role:=new.role;v_status:=new.status;
  elsif old.status is distinct from new.status and new.status='disabled' then
    v_event:='member.disabled';v_target:=new.user_id;v_org:=new.organization_id;v_role:=new.role;v_status:=new.status;
  elsif old.role is distinct from new.role then
    v_event:='member.role_changed';v_target:=new.user_id;v_org:=new.organization_id;v_role:=new.role;v_status:=new.status;
  else
    return new;
  end if;
  insert into public.bd_organization_audit_log
    (organization_id,actor_user_id,target_user_id,event_type,details)
  values
    (v_org,auth.uid(),v_target,v_event,jsonb_build_object('role',v_role,'status',v_status));
  return new;
end;
$$;

drop trigger if exists bd_org_invitation_audit on public.bd_organization_invitations;
create trigger bd_org_invitation_audit
after insert or update on public.bd_organization_invitations
for each row execute function public.bd_log_organization_invitation_change();

drop trigger if exists bd_org_member_audit on public.bd_organization_members;
create trigger bd_org_member_audit
after insert or update on public.bd_organization_members
for each row execute function public.bd_log_organization_member_change();

revoke all on function public.bd_log_organization_invitation_change() from public;
revoke all on function public.bd_log_organization_member_change() from public;
