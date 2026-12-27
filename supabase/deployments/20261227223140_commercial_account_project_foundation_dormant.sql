begin;
set local lock_timeout='5s';
-- Commercial account identity (staging/fixture only until production review).
-- Independent from operational roles and from every sandbox billing table.
-- No legacy profile grants or data policies are changed by this migration.

create table public.bd_commercial_accounts (
 id uuid primary key,
 plan_id text not null check(plan_id in ('profissional','empresarial','corporativo')),
 active boolean not null default false,
 billing_status text not null default 'pending'
   check(billing_status in ('pending','paid','past_due','canceled','refunded','suspended')),
 provider_environment text check(provider_environment='production'),
 verified_at timestamptz,
 coverage_until timestamptz,
 constraint bd_commercial_verified_paid check(billing_status <> 'paid' or
   (provider_environment='production' and provider_environment is not null
    and verified_at is not null and coverage_until is not null))
);
create table public.bd_commercial_account_members (
 account_id uuid not null references public.bd_commercial_accounts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null check(role in ('owner','manager','member','viewer')),
 active boolean not null default false,
 primary key(account_id,user_id)
);
create index bd_commercial_account_members_user_idx on public.bd_commercial_account_members(user_id);
alter table public.bd_commercial_accounts enable row level security;
alter table public.bd_commercial_account_members enable row level security;
revoke all on public.bd_commercial_accounts,public.bd_commercial_account_members from public, anon, authenticated;
grant select,insert,update,delete on public.bd_commercial_accounts,public.bd_commercial_account_members to service_role;

-- Never accept a user ID, tenant ID, role or payment status from the browser.
-- Account membership is explicit; legacy profile space is not inherited.
create function public.bd_commercial_my_account_status()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 result jsonb;
begin
 if actor is null then
  return jsonb_build_object('status','unauthorized','memberships','[]'::jsonb,'operationalAccessGranted',false);
 end if;
 -- A disabled profile is still a legacy profile; the UI must not bypass it.
 if exists (select 1 from public.bd_profiles where user_id=actor) then
  return jsonb_build_object('status','existing_profile','memberships','[]'::jsonb,'operationalAccessGranted',false);
 end if;
 select coalesce(jsonb_agg(
   jsonb_build_object('accountId',a.id,'planId',a.plan_id,'role',m.role,
      'billingState',case when not a.active then 'suspended'
       when a.billing_status='paid' and coalesce(a.provider_environment='production'
        and a.verified_at>=now()-interval '48 hours' and a.verified_at<=now()
        and a.coverage_until>now(),false) then 'verified'
       when a.billing_status='paid' then 'review_required'
       else a.billing_status end)
    order by a.id),'[]'::jsonb)
 into result
 from public.bd_commercial_accounts a
 join public.bd_commercial_account_members m on m.account_id=a.id
 where m.user_id=actor and m.active;
 return jsonb_build_object('status',case when jsonb_array_length(result)>0 then 'account_only' else 'not_enrolled' end,
   'memberships',result,'operationalAccessGranted',false);
end;
$$;
revoke all on function public.bd_commercial_my_account_status() from public,anon,authenticated;
grant execute on function public.bd_commercial_my_account_status() to authenticated;

-- Generic commercial capacity ledger. Staging migration after account identity.
-- Reservations affect only this ledger; they do not create or authorize domain resources.

create function public.bd_commercial_plan_capacity(p_plan text)
returns table(seats integer,projects integer,analyses integer)
language sql immutable set search_path='' as $$
 select v.seats,v.projects,v.analyses from
 (values ('profissional',1,10,20),('empresarial',10,50,100),('corporativo',50,null::integer,500)) v(plan,seats,projects,analyses)
 where v.plan=p_plan;
$$;
create table public.bd_commercial_capacity_usage (
 account_id uuid not null references public.bd_commercial_accounts(id) on delete cascade,
 kind text not null check(kind in ('project','analysis')),
 request_id uuid not null,
 usage_month date,
 released boolean not null default false,
 primary key(account_id,kind,request_id),
 constraint bd_commercial_capacity_usage_shape check(
  (kind='project' and usage_month is null) or
  (kind='analysis' and usage_month is not null and released=false))
);
create index bd_commercial_capacity_account_kind on public.bd_commercial_capacity_usage(account_id,kind,usage_month);
alter table public.bd_commercial_capacity_usage enable row level security;
revoke all on public.bd_commercial_capacity_usage from public,anon,authenticated,service_role;
-- Service callers use the locked functions, not direct ledger writes.

-- Protect active-seat allocations even if a trusted onboarding service writes directly.
create function public.bd_commercial_check_seat_capacity()
returns trigger language plpgsql security definer set search_path='' as $$
declare cap integer; used bigint; account uuid;
begin
 if TG_OP='DELETE' then
  perform 1 from public.bd_commercial_accounts where id=old.account_id for update;
  return old;
 end if;
 if TG_OP='UPDATE' then
  if new.account_id<>old.account_id or new.user_id<>old.user_id then
   raise exception 'membership identity is immutable' using errcode='23514';
  end if;
 end if;
 account:=new.account_id;
 select c.seats into cap from public.bd_commercial_accounts a
 cross join lateral public.bd_commercial_plan_capacity(a.plan_id) c
 where a.id=account for update of a;
 if cap is null then raise exception 'commercial account not found' using errcode='23514';end if;
 -- Deactivation and role changes also take the account lock before commit.
 if not new.active then return new;end if;
 if TG_OP='UPDATE' then if old.active then return new;end if;end if;
 select count(*) into used from public.bd_commercial_account_members where account_id=account and active;
 if used>=cap then raise exception 'commercial seat limit' using errcode='23514';end if;
 return new;
end $$;
create trigger bd_commercial_seat_capacity before insert or update or delete on public.bd_commercial_account_members
for each row execute function public.bd_commercial_check_seat_capacity();

create function public.bd_commercial_check_plan_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare cap integer;
begin
 if new.plan_id=old.plan_id then return new;end if;
 select seats into cap from public.bd_commercial_plan_capacity(new.plan_id);
 if cap is null or (select count(*) from public.bd_commercial_account_members where account_id=old.id and active)>cap
 then raise exception 'reduce active seats before changing plan' using errcode='23514';end if;
 return new;
end $$;
create trigger bd_commercial_plan_change before update of plan_id on public.bd_commercial_accounts
for each row execute function public.bd_commercial_check_plan_change();

-- Existing, active, explicitly enrolled members only. Global legacy profiles are excluded.
-- This evaluates payment freshness, not permission to perform a domain action.
create function public.bd_commercial_capacity_eligible(p_account uuid,p_actor uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.bd_commercial_accounts a join public.bd_commercial_account_members m on m.account_id=a.id
 where a.id=p_account and m.user_id=p_actor and m.active and m.role in ('owner','manager','member')
 and not exists(select 1 from public.bd_profiles p where p.user_id=p_actor)
 and a.active and a.billing_status='paid' and a.provider_environment='production'
 and a.verified_at>=now()-interval '48 hours' and a.verified_at<=now() and a.coverage_until>now());
$$;

-- Only a trusted backend may reserve capacity. Never call directly from a browser.
create function public.bd_commercial_reserve_capacity(p_account uuid,p_actor uuid,p_kind text,p_request uuid)
returns text language plpgsql security definer set search_path='' as $$
declare cap integer; used bigint; bucket date:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date; was_released boolean;
begin
 if p_account is null or p_actor is null or p_request is null or p_kind is null or p_kind not in ('project','analysis') then return 'invalid';end if;
 perform 1 from public.bd_commercial_accounts where id=p_account for update;
 if not found or not public.bd_commercial_capacity_eligible(p_account,p_actor) then return 'denied';end if;
 select released into was_released from public.bd_commercial_capacity_usage where account_id=p_account and kind=p_kind and request_id=p_request;
 if found then return case when was_released then 'released' else 'existing' end;end if;
 if p_kind='project' then
  select c.projects into cap from public.bd_commercial_accounts a cross join lateral public.bd_commercial_plan_capacity(a.plan_id) c where a.id=p_account;
  select count(*) into used from public.bd_commercial_capacity_usage where account_id=p_account and kind='project' and not released;
 else
  select c.analyses into cap from public.bd_commercial_accounts a cross join lateral public.bd_commercial_plan_capacity(a.plan_id) c where a.id=p_account;
  select count(*) into used from public.bd_commercial_capacity_usage where account_id=p_account and kind='analysis' and usage_month=bucket;
 end if;
 if cap is not null and used>=cap then return 'limit';end if;
 insert into public.bd_commercial_capacity_usage(account_id,kind,request_id,usage_month)
 values(p_account,p_kind,p_request,case when p_kind='analysis' then bucket else null end);
 return 'reserved';
end $$;

create function public.bd_commercial_release_project(p_account uuid,p_actor uuid,p_request uuid)
returns text language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if p_account is null or p_actor is null or p_request is null then return 'invalid';end if;
 perform 1 from public.bd_commercial_accounts where id=p_account for update;
 if not found or not public.bd_commercial_capacity_eligible(p_account,p_actor) or not exists(
 select 1 from public.bd_commercial_account_members where account_id=p_account and user_id=p_actor and active and role in ('owner','manager')
 ) then return 'denied';end if;
 update public.bd_commercial_capacity_usage set released=true where account_id=p_account and kind='project' and request_id=p_request and not released;
 get diagnostics n=row_count;
 if n=1 then return 'released';end if;
 if exists(select 1 from public.bd_commercial_capacity_usage where account_id=p_account and kind='project' and request_id=p_request and released) then return 'existing';end if;
 return 'not_found';
end $$;

create or replace function public.bd_commercial_my_account_status()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null then return jsonb_build_object('status','unauthorized','memberships','[]'::jsonb,'operationalAccessGranted',false);end if;
 if exists (select 1 from public.bd_profiles where user_id=actor) then
  return jsonb_build_object('status','existing_profile','memberships','[]'::jsonb,'operationalAccessGranted',false);
 end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'accountId',a.id,'planId',a.plan_id,'role',m.role,
   'billingState',case when not a.active then 'suspended'
    when a.billing_status='paid' and coalesce(a.provider_environment='production' and
    a.verified_at>=now()-interval '48 hours' and a.verified_at<=now() and a.coverage_until>now(),false) then 'verified'
    when a.billing_status='paid' then 'review_required' else a.billing_status end,
   'limits',jsonb_build_object('seats',c.seats,'projects',c.projects,'analyses',c.analyses),
   'usage',jsonb_build_object(
    'seats',(select count(*) from public.bd_commercial_account_members x where x.account_id=a.id and x.active),
    'projects',(select count(*) from public.bd_commercial_capacity_usage x where x.account_id=a.id and x.kind='project' and not x.released),
    'analyses',(select count(*) from public.bd_commercial_capacity_usage x where x.account_id=a.id and x.kind='analysis' and x.usage_month=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date))
  ) order by a.id),'[]'::jsonb) into result
 from public.bd_commercial_accounts a join public.bd_commercial_account_members m on m.account_id=a.id
 cross join lateral public.bd_commercial_plan_capacity(a.plan_id) c
 where m.user_id=actor and m.active;
 return jsonb_build_object('status',case when jsonb_array_length(result)>0 then 'account_only' else 'not_enrolled' end,
 'memberships',result,'operationalAccessGranted',false);
end $$;
revoke all on function public.bd_commercial_plan_capacity(text),public.bd_commercial_check_seat_capacity(),public.bd_commercial_check_plan_change(),
 public.bd_commercial_capacity_eligible(uuid,uuid),public.bd_commercial_reserve_capacity(uuid,uuid,text,uuid),
 public.bd_commercial_release_project(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.bd_commercial_reserve_capacity(uuid,uuid,text,uuid),public.bd_commercial_release_project(uuid,uuid,uuid) to service_role;
revoke all on function public.bd_commercial_my_account_status() from public,anon,authenticated;
grant execute on function public.bd_commercial_my_account_status() to authenticated;

-- Staged commercial project registry (separate from existing operational, portal and personal records).
-- Apply only after commercial-account-identity.sql and commercial-account-capacity.sql.
-- This migration never maps legacy records, grants the admin role, or authorizes domain modules.

create schema if not exists bd_commercial_private;
revoke all on schema bd_commercial_private from public,anon,authenticated,service_role;
grant usage on schema bd_commercial_private to authenticated;

create table bd_commercial_private.projects (
 account_id uuid not null references public.bd_commercial_accounts(id) on delete restrict,
 id uuid not null,
 title text not null check(length(btrim(title)) between 1 and 160),
 created_by uuid references auth.users(id) on delete set null,
 archived boolean not null default false,
 revision integer not null default 1 check(revision>0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(account_id,id)
);
alter table bd_commercial_private.projects enable row level security;
revoke all on bd_commercial_private.projects from public,anon,authenticated,service_role;

-- Reject a downgrade that would make existing live projects exceed the new
-- plan. Prior analysis usage remains historical; no new reservations are allowed
-- once that month's new limit is reached.
create or replace function public.bd_commercial_check_plan_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare seat_cap integer; project_cap integer;
begin
 if new.plan_id=old.plan_id then return new;end if;
 select seats,projects into seat_cap,project_cap from public.bd_commercial_plan_capacity(new.plan_id);
 if seat_cap is null or (select count(*) from public.bd_commercial_account_members where account_id=old.id and active)>seat_cap then
  raise exception 'reduce active seats before changing plan' using errcode='23514';
 end if;
 if project_cap is not null and (select count(*) from public.bd_commercial_capacity_usage where account_id=old.id and kind='project' and not released)>project_cap then
  raise exception 'archive active projects before changing plan' using errcode='23514';
 end if;
 return new;
end $$;
revoke all on function public.bd_commercial_check_plan_change() from public,anon,authenticated,service_role;

-- Every request derives the actor from the authenticated session. The account is
-- caller-selected but never caller-authorized. The account row lock also serializes
-- authorized writes with seat, plan, payment-state and capacity changes.
create function bd_commercial_private.project_request(
 p_account uuid,p_action text,p_project uuid,p_title text,p_revision integer,p_after uuid,p_limit integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); member_role text; account_active boolean; item bd_commercial_private.projects%rowtype;
 title_value text:=btrim(p_title); capacity text; entries jsonb; next_cursor uuid; page_size integer;
 result jsonb; paid boolean;
begin
 if actor is null or p_account is null or p_action is null or p_action not in ('list','create','rename','archive') then
  return jsonb_build_object('status','denied','operationalAccessGranted',false);
 end if;
 -- Do not route a legacy administrator or an inactive portal profile into a commercial account.
 if exists(select 1 from public.bd_profiles p where p.user_id=actor) then
  return jsonb_build_object('status','denied','operationalAccessGranted',false);
 end if;
 -- Reject unrelated actors before locking any target account, then re-check the
 -- membership under the account lock to close the authorization race.
 if not exists(select 1 from public.bd_commercial_account_members m
  where m.account_id=p_account and m.user_id=actor and m.active) then
  return jsonb_build_object('status','denied','operationalAccessGranted',false);
 end if;
 -- Row lock prevents a concurrent member removal, downgrade or cancellation while a write is committed.
 select a.active into account_active from public.bd_commercial_accounts a where a.id=p_account for update;
 if not found or account_active is distinct from true then
  return jsonb_build_object('status','denied','operationalAccessGranted',false);
 end if;
 select m.role into member_role from public.bd_commercial_account_members m
  where m.account_id=p_account and m.user_id=actor and m.active;
 if member_role is null then return jsonb_build_object('status','denied','operationalAccessGranted',false);end if;
 paid:=coalesce(public.bd_commercial_capacity_eligible(p_account,actor),false);

 -- Members retain read-only access to their own project metadata during a billing
 -- lapse. Account suspension and membership revocation deny even metadata reads.
 if p_action='list' then
  if p_project is not null or p_title is not null or p_revision is not null or p_limit is null or p_limit<1 or p_limit>100 then
   return jsonb_build_object('status','invalid','operationalAccessGranted',false);
  end if;
  page_size:=p_limit;
  with fetched as (
   select id,title,archived,revision from bd_commercial_private.projects
   where account_id=p_account and (p_after is null or id>p_after)
   order by id limit page_size+1
  ), page as (
   select * from fetched order by id limit page_size
  )
  select coalesce(jsonb_agg(jsonb_build_object('projectId',p.id,'title',p.title,'archived',p.archived,'revision',p.revision) order by p.id),'[]'::jsonb),
    (case when (select count(*) from fetched)>page_size then (array_agg(p.id order by p.id desc))[1] else null end)
  into entries,next_cursor from page p;
  return jsonb_build_object('status','ok','projects',entries,'nextCursor',next_cursor,
   'canWrite',paid,'canArchive',paid and member_role in ('owner','manager'),'operationalAccessGranted',false);
 end if;

 if not paid or p_project is null or p_after is not null then
  return jsonb_build_object('status','denied','operationalAccessGranted',false);
 end if;
 if p_action in ('create','rename') and (title_value is null or length(title_value) not between 1 and 160) then
  return jsonb_build_object('status','invalid','operationalAccessGranted',false);
 end if;
 if (p_action='create' and p_revision is not null) or (p_action in ('rename','archive') and (p_revision is null or p_revision<1)) or
    (p_action='archive' and p_title is not null) then
  return jsonb_build_object('status','invalid','operationalAccessGranted',false);
 end if;
 if p_action='archive' and member_role not in ('owner','manager') then
  return jsonb_build_object('status','denied','operationalAccessGranted',false);
 end if;
 select * into item from bd_commercial_private.projects p where p.account_id=p_account and p.id=p_project for update;
 if p_action='create' then
  if found then
   if item.archived or item.title<>title_value then return jsonb_build_object('status','conflict','operationalAccessGranted',false);end if;
   result:=jsonb_build_object('status','existing');
  else
   -- Actual registry insertion and quota consumption are one transaction. A
   -- pre-existing unbound reservation is never treated as a newly created project.
   capacity:=public.bd_commercial_reserve_capacity(p_account,actor,'project',p_project);
   if capacity<>'reserved' then
    return jsonb_build_object('status',case capacity when 'limit' then 'limit' when 'denied' then 'denied' else 'conflict' end,'operationalAccessGranted',false);
   end if;
   insert into bd_commercial_private.projects(account_id,id,title,created_by)
    values(p_account,p_project,title_value,actor) returning * into item;
   result:=jsonb_build_object('status','created');
  end if;
 else
  -- Generic denial for missing/foreign IDs. Only account-scoped rows can be read or written.
  if not found then return jsonb_build_object('status','denied','operationalAccessGranted',false);end if;
  if item.archived then
   if p_action='archive' then result:=jsonb_build_object('status','existing');
   else return jsonb_build_object('status','conflict','operationalAccessGranted',false);end if;
  elsif item.revision<>p_revision then
   return jsonb_build_object('status','conflict','operationalAccessGranted',false);
  elsif p_action='rename' then
   if item.title=title_value then result:=jsonb_build_object('status','existing');
   else
    update bd_commercial_private.projects set title=title_value,revision=revision+1,updated_at=clock_timestamp()
     where account_id=p_account and id=p_project returning * into item;
    result:=jsonb_build_object('status','renamed');
   end if;
  else
   capacity:=public.bd_commercial_release_project(p_account,actor,p_project);
   if capacity<>'released' then return jsonb_build_object('status','conflict','operationalAccessGranted',false);end if;
   update bd_commercial_private.projects set archived=true,revision=revision+1,updated_at=clock_timestamp()
    where account_id=p_account and id=p_project returning * into item;
   result:=jsonb_build_object('status','archived');
  end if;
 end if;
 return result||jsonb_build_object('project',jsonb_build_object('projectId',item.id,'title',item.title,'archived',item.archived,'revision',item.revision),'operationalAccessGranted',false);
end $$;
revoke all on function bd_commercial_private.project_request(uuid,text,uuid,text,integer,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function bd_commercial_private.project_request(uuid,text,uuid,text,integer,uuid,integer) to authenticated;

-- Public API wrapper is security INVOKER. The narrow private implementation is
-- not an exposed Data API schema, and requires the caller's verified auth.uid().
create function public.bd_commercial_project_request(
 p_account uuid,p_action text,p_project uuid default null,p_title text default null,p_revision integer default null,
 p_after uuid default null,p_limit integer default 50
) returns jsonb language sql security invoker set search_path='' as $$
 select bd_commercial_private.project_request(p_account,p_action,p_project,p_title,p_revision,p_after,p_limit);
$$;
revoke all on function public.bd_commercial_project_request(uuid,text,uuid,text,integer,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.bd_commercial_project_request(uuid,text,uuid,text,integer,uuid,integer) to authenticated;

-- Exposed status endpoint is an invoker wrapper. Privileged lookup lives in private schema.
alter function public.bd_commercial_my_account_status() set schema bd_commercial_private;
revoke all on function bd_commercial_private.bd_commercial_my_account_status() from public,anon,authenticated,service_role;
grant execute on function bd_commercial_private.bd_commercial_my_account_status() to authenticated;
create function public.bd_commercial_my_account_status() returns jsonb language sql stable security invoker set search_path='' as $$
 select bd_commercial_private.bd_commercial_my_account_status()
$$;
revoke all on function public.bd_commercial_my_account_status() from public,anon,authenticated,service_role;
grant execute on function public.bd_commercial_my_account_status() to authenticated;

do $$ begin
 if exists(select 1 from public.bd_commercial_accounts) or exists(select 1 from public.bd_commercial_account_members) or exists(select 1 from public.bd_commercial_capacity_usage) or exists(select 1 from bd_commercial_private.projects) then raise exception 'unexpected new account data';end if;
 if has_table_privilege('authenticated','public.bd_commercial_accounts','SELECT') or has_table_privilege('authenticated','public.bd_commercial_account_members','INSERT') or has_table_privilege('authenticated','public.bd_commercial_capacity_usage','INSERT') or has_table_privilege('authenticated','bd_commercial_private.projects','SELECT') or has_function_privilege('anon','public.bd_commercial_my_account_status()','EXECUTE') or has_function_privilege('anon','public.bd_commercial_project_request(uuid,text,uuid,text,integer,uuid,integer)','EXECUTE') or has_function_privilege('authenticated','public.bd_commercial_reserve_capacity(uuid,uuid,text,uuid)','EXECUTE') then raise exception 'commercial grants unsafe';end if;
end $$;

commit;