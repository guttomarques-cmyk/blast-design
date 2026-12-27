-- Staged commercial project registry (separate from existing operational, portal and personal records).
-- Apply only after commercial-account-identity.sql and commercial-account-capacity.sql.
-- This migration never maps legacy records, grants the admin role, or authorizes domain modules.
begin;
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
commit;
