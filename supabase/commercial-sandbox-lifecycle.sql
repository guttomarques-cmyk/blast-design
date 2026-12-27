-- Shadow commercial lifecycle: run ONLY in disposable homologation. No operational grants.
begin;
create table public.bd_sb_tenants (
 id uuid primary key references public.bd_commercial_sandbox_checkouts(id),
 owner_id uuid not null references auth.users(id),
 subscription_id text not null unique,
 plan_id text not null check (plan_id in ('profissional','empresarial','corporativo')),
 period text not null check (period in ('monthly','annual')),
 amount_cents int not null check (amount_cents > 0),
 subscription_active boolean not null default false,
 checked_at timestamptz not null
);
create table public.bd_sb_members (
 tenant_id uuid not null references public.bd_sb_tenants(id),
 user_id uuid not null references auth.users(id),
 role text not null check (role in ('owner','manager','member','viewer')),
 primary key (tenant_id,user_id)
);
create table public.bd_sb_payments (
 id text primary key,
 tenant_id uuid not null references public.bd_sb_tenants(id),
 due_date date not null,
 paid boolean not null,
 checked_at timestamptz not null
);
create index bd_sb_payment_due on public.bd_sb_payments(tenant_id,due_date desc);
create table public.bd_sb_events (
 id text primary key,
 kind text not null check (kind in ('payment','subscription')),
 resource_id text not null,
 event_name text not null,
 received_at timestamptz not null default now(),
 processed_at timestamptz,
 result text
);
create table public.bd_sb_project_slots (
 tenant_id uuid not null references public.bd_sb_tenants(id),
 project_id uuid not null,
 archived boolean not null default false,
 primary key (tenant_id,project_id)
);
create table public.bd_sb_ai_usage (
 tenant_id uuid not null references public.bd_sb_tenants(id),
 request_id uuid not null,
 usage_month date not null,
 primary key (tenant_id,request_id)
);
create index bd_sb_ai_month on public.bd_sb_ai_usage(tenant_id,usage_month);
do $$
declare t text;
begin
 foreach t in array array['bd_sb_tenants','bd_sb_members','bd_sb_payments','bd_sb_events','bd_sb_project_slots','bd_sb_ai_usage'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end $$;
-- Persist only event pointers, before acknowledging to the provider.
create function public.bd_sb_enqueue(p_id text,p_kind text,p_resource text,p_event text)
returns text language plpgsql security invoker set search_path='' as $$
declare e public.bd_sb_events%rowtype;
begin
 if p_id is null or p_id !~ '^[A-Za-z0-9_&-]{1,200}$'
 or p_kind is null or p_kind not in ('payment','subscription') or p_resource is null
 or p_resource !~ '^(pay|sub)_[A-Za-z0-9_-]{1,100}$'
 or p_event is null or p_event !~ '^(PAYMENT|SUBSCRIPTION)_[A-Z_]{1,80}$' then
  raise exception 'invalid event' using errcode='22023';
 end if;
 insert into public.bd_sb_events(id,kind,resource_id,event_name)
 values(p_id,p_kind,p_resource,p_event) on conflict(id) do nothing;
 select * into e from public.bd_sb_events where id=p_id for update;
 if (e.kind,e.resource_id,e.event_name) is distinct from (p_kind,p_resource,p_event) then return 'conflict'; end if;
 return case when e.processed_at is null then 'pending' else 'done' end;
end $$;
-- The caller is server-only and must verify the signed checkout and re-read Asaas.
-- No identity, price or paid flag supplied by an app user is accepted.
create function public.bd_sb_apply_payment(
 p_event text,p_payment text,p_subscription text,p_attempt uuid,p_checkout uuid,
 p_amount int,p_subscription_amount int,p_cycle text,p_sub_active boolean,p_paid boolean,
 p_due date,p_checked timestamptz
) returns text language plpgsql security invoker set search_path='' as $$
declare e public.bd_sb_events%rowtype; t public.bd_sb_tenants%rowtype; c public.bd_commercial_sandbox_checkouts%rowtype;
 good boolean;
begin
 select * into e from public.bd_sb_events where id=p_event for update;
 if not found or e.kind<>'payment' or e.resource_id<>p_payment then raise exception 'event mismatch'; end if;
 if e.processed_at is not null then return 'done'; end if;
 if p_payment is null or p_subscription is null or p_payment !~ '^pay_[A-Za-z0-9_-]{1,100}$' or p_subscription !~ '^sub_[A-Za-z0-9_-]{1,100}$'
 or p_amount is null or p_due is null or p_checked is null or p_checked>clock_timestamp()+interval '1 minute' then raise exception 'invalid snapshot';end if;
 -- Serializes first binding with concurrent events for the same provider subscription.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_subscription,0));
 select * into t from public.bd_sb_tenants where subscription_id=p_subscription for update;
 if not found then
  if p_attempt is null or p_checkout is null then return 'unmatched';end if;
  select * into c from public.bd_commercial_sandbox_checkouts
    where id=p_attempt and checkout_id=p_checkout and state in ('ready','expired') and proof is not null for update;
  if not found or c.amount_cents is distinct from p_amount or c.amount_cents is distinct from p_subscription_amount
    or p_cycle is distinct from (case c.period when 'annual' then 'YEARLY' else 'MONTHLY' end) then return 'unmatched';end if;
  if exists(select 1 from public.bd_sb_tenants where id=c.id) then return 'unmatched';end if;
  insert into public.bd_sb_tenants(id,owner_id,subscription_id,plan_id,period,amount_cents,checked_at)
    values(c.id,c.owner_id,p_subscription,c.plan_id,c.period,c.amount_cents,p_checked-interval '1 microsecond') returning * into t;
  insert into public.bd_sb_members values(t.id,t.owner_id,'owner');
 end if;
 if p_attempt is not null and p_attempt<>t.id then return 'unmatched';end if;
 if exists(select 1 from public.bd_sb_payments where id=p_payment and tenant_id<>t.id) then raise exception 'payment binding mismatch'; end if;
 good := coalesce(p_sub_active and p_subscription_amount=t.amount_cents
   and p_cycle=case t.period when 'annual' then 'YEARLY' else 'MONTHLY' end,false);
 update public.bd_sb_tenants set subscription_active=good,checked_at=p_checked
  where id=t.id and checked_at<p_checked;
 insert into public.bd_sb_payments(id,tenant_id,due_date,paid,checked_at)
 values(p_payment,t.id,p_due,coalesce(p_paid and p_amount=t.amount_cents,false),p_checked)
 on conflict(id) do update set due_date=excluded.due_date,paid=excluded.paid,checked_at=excluded.checked_at
 where bd_sb_payments.tenant_id=excluded.tenant_id and bd_sb_payments.checked_at<excluded.checked_at;
 update public.bd_sb_events set processed_at=clock_timestamp(),result='applied' where id=p_event;
 return 'applied';
end $$;
create function public.bd_sb_apply_subscription(p_event text,p_subscription text,p_active boolean,p_amount int,p_cycle text,p_checked timestamptz)
returns text language plpgsql security invoker set search_path='' as $$
declare e public.bd_sb_events%rowtype; t public.bd_sb_tenants%rowtype;
begin
 select * into e from public.bd_sb_events where id=p_event for update;
 if not found or e.kind<>'subscription' or e.resource_id<>p_subscription then raise exception 'event mismatch';end if;
 if e.processed_at is not null then return 'done';end if;
 if p_checked is null or p_checked>clock_timestamp()+interval '1 minute' then raise exception 'invalid snapshot';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_subscription,0));
 select * into t from public.bd_sb_tenants where subscription_id=p_subscription for update;
 if not found then return 'unmatched';end if;
 update public.bd_sb_tenants set checked_at=p_checked,subscription_active=coalesce(p_active and p_amount=t.amount_cents and
    p_cycle=case t.period when 'annual' then 'YEARLY' else 'MONTHLY' end,false)
 where id=t.id and checked_at<p_checked;
 update public.bd_sb_events set processed_at=clock_timestamp(),result='applied' where id=p_event;
 return 'applied';
end $$;
-- Fail closed: latest due cycle only; future pending renewals do not cancel an already paid cycle.
-- The short staleness window prevents indefinite grants if webhook delivery stops.
create function public.bd_sb_can_use(p_tenant uuid,p_actor uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(
 select 1 from public.bd_sb_tenants t join public.bd_sb_members m on m.tenant_id=t.id
 cross join lateral (select (now() at time zone 'America/Sao_Paulo')::date as today) d
 join lateral (
  select max(p.due_date) as due from public.bd_sb_payments p where p.tenant_id=t.id and p.due_date<=d.today
 ) latest on true
 join lateral (
  select count(*) as n, bool_and(p.paid) as paid, min(p.checked_at) as checked_at
  from public.bd_sb_payments p where p.tenant_id=t.id and p.due_date=coalesce(latest.due,d.today+1)
 ) current_payment on true
 where t.id=p_tenant and m.user_id=p_actor and t.subscription_active
 and t.checked_at>=now()-interval '48 hours' and current_payment.checked_at>=now()-interval '48 hours'
 and current_payment.n=1 and current_payment.paid
 and d.today<coalesce(latest.due,d.today+1)+case t.period when 'annual' then interval '1 year' else interval '1 month' end
 );
$$;
-- All mutations serialize per test tenant, including quota and role checks.
create function public.bd_sb_allocate(p_tenant uuid,p_actor uuid,p_kind text,p_id uuid)
returns text language plpgsql security invoker set search_path='' as $$
declare t public.bd_sb_tenants%rowtype; cap int; used int; m date;
begin
 select * into t from public.bd_sb_tenants where id=p_tenant for update;
 if not found or not public.bd_sb_can_use(p_tenant,p_actor) or
 not exists(select 1 from public.bd_sb_members where tenant_id=p_tenant and user_id=p_actor and role in ('owner','manager','member')) then return 'denied'; end if;
 if p_id is null then return 'invalid';end if;
 if p_kind='project' then
  if exists(select 1 from public.bd_sb_project_slots where tenant_id=p_tenant and project_id=p_id and not archived) then return 'existing';end if;
  if exists(select 1 from public.bd_sb_project_slots where tenant_id=p_tenant and project_id=p_id and archived) then return 'archived';end if;
  cap:=case t.plan_id when 'profissional' then 10 when 'empresarial' then 50 else null end;
  select count(*) into used from public.bd_sb_project_slots where tenant_id=p_tenant and not archived;
  if cap is not null and used>=cap then return 'limit';end if;
  insert into public.bd_sb_project_slots values(p_tenant,p_id,false);
 elsif p_kind='ai' then
  if exists(select 1 from public.bd_sb_ai_usage where tenant_id=p_tenant and request_id=p_id) then return 'existing';end if;
  m:=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date;
  cap:=case t.plan_id when 'profissional' then 20 when 'empresarial' then 100 else 500 end;
  select count(*) into used from public.bd_sb_ai_usage where tenant_id=p_tenant and usage_month=m;
  if used>=cap then return 'limit';end if;
  insert into public.bd_sb_ai_usage values(p_tenant,p_id,m);
 else return 'invalid';end if;
 return 'allocated';
end $$;
create function public.bd_sb_add_member(p_tenant uuid,p_actor uuid,p_user uuid,p_role text)
returns text language plpgsql security invoker set search_path='' as $$
declare t public.bd_sb_tenants%rowtype; actor_role text; cap int;
begin
 select * into t from public.bd_sb_tenants where id=p_tenant for update;
 if not found or not public.bd_sb_can_use(p_tenant,p_actor) then return 'denied';end if;
 select role into actor_role from public.bd_sb_members where tenant_id=p_tenant and user_id=p_actor;
 if actor_role not in ('owner','manager') or actor_role is null or p_role not in ('manager','member','viewer') or p_role is null
 or (actor_role='manager' and p_role='manager') then return 'denied';end if;
 if exists(select 1 from public.bd_sb_members where tenant_id=p_tenant and user_id=p_user) then return 'existing';end if;
 cap:=case t.plan_id when 'profissional' then 1 when 'empresarial' then 10 else 50 end;
 if (select count(*) from public.bd_sb_members where tenant_id=p_tenant)>=cap then return 'limit';end if;
 insert into public.bd_sb_members values(p_tenant,p_user,p_role);
 return 'allocated';
end $$;
-- Nothing is executable by clients (or auth.uid callers); a server adapter must authenticate actors.
do $$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace
 and proname in ('bd_sb_enqueue','bd_sb_apply_payment','bd_sb_apply_subscription','bd_sb_can_use','bd_sb_allocate','bd_sb_add_member') loop
  execute format('revoke all on function %s from public, anon, authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;
commit;
