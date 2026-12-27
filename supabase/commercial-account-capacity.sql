-- Generic commercial capacity ledger. Staging migration after account identity.
-- Reservations affect only this ledger; they do not create or authorize domain resources.
begin;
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
commit;
