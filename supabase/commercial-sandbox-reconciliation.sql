-- Additive, Sandbox-only, after commercial-sandbox-lifecycle.sql.
-- Never run in the operational Supabase project.
begin;
alter table public.bd_sb_events
 add column attempt_count integer not null default 0 check(attempt_count>=0),
 add column next_attempt_at timestamptz not null default now(),
 add column lease_id uuid,
 add column lease_until timestamptz,
 add column last_outcome text;
create index bd_sb_event_retry_due on public.bd_sb_events(next_attempt_at,id)
 where processed_at is null;
alter table public.bd_sb_tenants
 add column reconcile_after timestamptz not null default now(),
 add column reconcile_lease uuid,
 add column reconcile_lease_until timestamptz,
 add column reconcile_failures integer not null default 0 check(reconcile_failures>=0),
 add column reconcile_outcome text;
create index bd_sb_tenant_refresh_due on public.bd_sb_tenants(reconcile_after,id);

-- Use a durable lease, not an in-memory retry counter. A stopped worker releases
-- the lease by expiry; overlapping cron runs cannot claim the same live lease.
create function public.bd_sb_claim_events(p_limit integer,p_event_id text default null)
returns table(id text,kind text,resource_id text,event_name text,lease_id uuid)
language sql security invoker set search_path='' as $$
 with picked as (
   select e.id from public.bd_sb_events e
   where e.processed_at is null and e.next_attempt_at<=clock_timestamp()
     and (e.lease_until is null or e.lease_until<=clock_timestamp())
     and (p_event_id is null or e.id=p_event_id)
   order by e.next_attempt_at,e.id
   limit greatest(0,least(coalesce(p_limit,0),10))
   for update skip locked
 ), claimed as (
   update public.bd_sb_events e set lease_id=pg_catalog.gen_random_uuid(),
     lease_until=clock_timestamp()+interval '5 minutes',
     attempt_count=least(e.attempt_count,1000000)+1
   from picked where e.id=picked.id
   returning e.id,e.kind,e.resource_id,e.event_name,e.lease_id
 )
 select * from claimed;
$$;
create or replace function public.bd_sb_finish_event(p_id text,p_lease uuid,p_outcome text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if p_outcome is null or p_outcome not in ('applied','done','unmatched','retry','ignored_non_recurring') then raise exception 'invalid outcome'; end if;
 -- An unrelated standalone event may be closed only by a live service claim
 -- after an authoritative provider read. An overdue event must also have a
 -- prior terminal standalone creation for the same resource. Never change the ledger.
 if p_outcome='ignored_non_recurring' then
  update public.bd_sb_events e set processed_at=clock_timestamp(),result='ignored_non_recurring',
    last_outcome='ignored_non_recurring',lease_id=null,lease_until=null
  where e.id=p_id and e.lease_id=p_lease and e.lease_until>clock_timestamp()
    and e.processed_at is null and e.kind='payment'
    and (e.event_name='PAYMENT_CREATED' or
      (e.event_name='PAYMENT_OVERDUE' and exists(
        select 1 from public.bd_sb_events prior
        where prior.resource_id=e.resource_id and prior.kind='payment'
          and prior.event_name='PAYMENT_CREATED' and prior.processed_at is not null
          and prior.result='ignored_non_recurring' and prior.last_outcome='ignored_non_recurring'
      )))
    and not exists(select 1 from public.bd_sb_payments p where p.id=e.resource_id);
  get diagnostics n=row_count;
  return n=1;
 end if;
 -- apply_* marks successful events processed in its own atomic transaction.
 -- Never trust an acknowledgement to mark an otherwise pending event applied.
 update public.bd_sb_events e set lease_id=null,lease_until=null,
   last_outcome=case when e.processed_at is not null then 'applied'
    when p_outcome='unmatched' then 'unmatched' else 'retry' end,
   next_attempt_at=clock_timestamp()+make_interval(mins=>least(360,5*(1<<least(e.attempt_count,6))))
 where e.id=p_id and e.lease_id=p_lease;
 get diagnostics n=row_count;
 return n=1;
end $$;

create function public.bd_sb_claim_tenants(p_limit integer)
returns table(id uuid,subscription_id text,reconcile_lease uuid)
language sql security invoker set search_path='' as $$
 with picked as (
   select t.id from public.bd_sb_tenants t
   where t.reconcile_after<=clock_timestamp()
     and (t.reconcile_lease_until is null or t.reconcile_lease_until<=clock_timestamp())
   order by t.reconcile_after,t.id
   limit greatest(0,least(coalesce(p_limit,0),5))
   for update skip locked
 ), claimed as (
   update public.bd_sb_tenants t set reconcile_lease=pg_catalog.gen_random_uuid(),
      reconcile_lease_until=clock_timestamp()+interval '10 minutes'
   from picked where t.id=picked.id
   returning t.id,t.subscription_id,t.reconcile_lease
 )
 select * from claimed;
$$;

-- Atomic whole-subscription snapshot. Only a previously verified/bound tenant
-- is eligible. Reject stale snapshots; never combine partial pages and never
-- turn an ambiguous payment into paid. Provider resources cannot move tenants.
create or replace function public.bd_sb_apply_reconciliation(
 p_tenant uuid,p_lease uuid,p_subscription text,p_active boolean,
 p_amount integer,p_cycle text,p_payments jsonb,p_checked timestamptz
) returns text language plpgsql security invoker set search_path='' as $$
declare t public.bd_sb_tenants%rowtype; item record;
begin
 if p_checked is null or p_checked>clock_timestamp()+interval '1 minute'
   or p_checked<clock_timestamp()-interval '10 minutes'
   or p_subscription is null or p_subscription !~ '^sub_[A-Za-z0-9_-]{1,100}$'
   or p_active is null or (p_payments is null and (p_active or p_amount is not null or p_cycle is not null))
   or (p_payments is not null and (jsonb_typeof(p_payments)<>'array' or jsonb_array_length(p_payments)>300)) then raise exception 'invalid snapshot'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_subscription,0));
 select * into t from public.bd_sb_tenants where id=p_tenant and subscription_id=p_subscription for update;
 if not found or t.reconcile_lease is distinct from p_lease or p_lease is null
   or t.reconcile_lease_until is null or t.reconcile_lease_until<=clock_timestamp() then return 'unmatched'; end if;
 if t.checked_at>=p_checked or exists(select 1 from public.bd_sb_payments where tenant_id=t.id and checked_at>=p_checked) then return 'stale'; end if;
 -- A deleted subscription is an authoritative access denial, not proof that
 -- its historical payments were refunded. A NULL list is allowed only for
 -- the provider's missing-subscription result, and preserves payment history.
 if p_payments is null then
   update public.bd_sb_tenants set subscription_active=false,checked_at=p_checked,
     reconcile_after=clock_timestamp()+interval '12 hours',reconcile_lease=null,
     reconcile_lease_until=null,reconcile_outcome='applied',reconcile_failures=0
   where id=t.id;
   return 'applied';
 end if;
 if exists(select 1 from jsonb_to_recordset(p_payments) as x(id text,due_date date,amount_cents integer,paid boolean)
   where x.id is null or x.id !~ '^pay_[A-Za-z0-9_-]{1,100}$'
      or x.due_date is null or x.amount_cents is null or x.amount_cents<=0 or x.paid is null)
 or exists(select 1 from jsonb_to_recordset(p_payments) as x(id text) group by x.id having count(*)>1)
 or exists(select 1 from jsonb_to_recordset(p_payments) as x(id text)
     join public.bd_sb_payments p on p.id=x.id where p.tenant_id<>t.id)
 then raise exception 'payment snapshot mismatch';end if;
 -- An absent payment in a FULL authoritative list is no longer evidence of
 -- payment. Preserve the id and original date for audit; mark it not paid.
 update public.bd_sb_payments p set paid=false,checked_at=p_checked
 where p.tenant_id=t.id and not exists(
   select 1 from jsonb_to_recordset(p_payments) as x(id text) where x.id=p.id);
 for item in select * from jsonb_to_recordset(p_payments)
    as x(id text,due_date date,amount_cents integer,paid boolean) loop
  insert into public.bd_sb_payments(id,tenant_id,due_date,paid,checked_at)
    values(item.id,t.id,item.due_date,item.paid and item.amount_cents=t.amount_cents,p_checked)
  on conflict(id) do update set due_date=excluded.due_date,paid=excluded.paid,checked_at=excluded.checked_at
    where bd_sb_payments.tenant_id=excluded.tenant_id and bd_sb_payments.checked_at<excluded.checked_at;
 end loop;
 update public.bd_sb_tenants set subscription_active=coalesce(p_active and p_amount=t.amount_cents and
   p_cycle=(case t.period when 'annual' then 'YEARLY' else 'MONTHLY' end),false),
   checked_at=p_checked,reconcile_after=clock_timestamp()+interval '12 hours',
   reconcile_lease=null,reconcile_lease_until=null,reconcile_outcome='applied',reconcile_failures=0
 where id=t.id;
 return 'applied';
end $$;
create function public.bd_sb_fail_reconciliation(p_tenant uuid,p_lease uuid,p_outcome text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if p_outcome is null or p_outcome not in ('stale','retry','unmatched') then raise exception 'invalid outcome';end if;
 update public.bd_sb_tenants t set reconcile_lease=null,reconcile_lease_until=null,
   reconcile_outcome=p_outcome,reconcile_failures=least(t.reconcile_failures,1000000)+1,
   reconcile_after=clock_timestamp()+make_interval(mins=>least(360,15*(1<<least(t.reconcile_failures,5))))
 where t.id=p_tenant and t.reconcile_lease=p_lease;
 get diagnostics n=row_count;
 return n=1;
end $$;
-- Service-only minimal diagnostic counts; no IDs, owners or provider payload.
create function public.bd_sb_reconciliation_health()
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
  'pending_events',(select count(*) from public.bd_sb_events where processed_at is null),
  'retry_events',(select count(*) from public.bd_sb_events where processed_at is null and attempt_count>0),
  'oldest_pending_at',(select min(received_at) from public.bd_sb_events where processed_at is null),
  'stale_tenants',(select count(*) from public.bd_sb_tenants where checked_at<now()-interval '48 hours'),
  'refresh_due',(select count(*) from public.bd_sb_tenants where reconcile_after<=now()),
  'last_success_at',(select max(checked_at) from public.bd_sb_tenants where reconcile_outcome='applied')
 );
$$;
do $$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in
 ('bd_sb_claim_events','bd_sb_finish_event','bd_sb_claim_tenants','bd_sb_apply_reconciliation','bd_sb_fail_reconciliation','bd_sb_reconciliation_health') loop
  execute format('revoke all on function %s from public, anon, authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;
commit;
