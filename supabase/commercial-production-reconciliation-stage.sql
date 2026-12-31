-- Staged reconciliation and account provisioning. No production application.
begin;
set local lock_timeout='5s';
create table bd_commercial_private.billing_bindings (
 order_id uuid primary key references bd_commercial_private.billing_orders(id) on delete restrict,
 subscription_id text not null unique check(subscription_id ~ '^sub_[A-Za-z0-9_-]{1,100}$'),
 customer_id text not null check(customer_id ~ '^cus_[A-Za-z0-9_-]{1,100}$'),
 payment_id text not null check(payment_id ~ '^pay_[A-Za-z0-9_-]{1,100}$'),
 state text not null check(state in ('verified_candidate','pending','past_due','refunded','canceled','review_required')),
 checked_at timestamptz not null,
 coverage_until date,
 account_id uuid unique references public.bd_commercial_accounts(id) on delete restrict,
 check(state<>'verified_candidate' or coverage_until is not null)
);
alter table bd_commercial_private.billing_bindings enable row level security;
revoke all on bd_commercial_private.billing_bindings from public,anon,authenticated,service_role;
create index billing_events_pending on bd_commercial_private.billing_event_inbox(next_retry_at,received_at) where status in ('pending','processing');

-- A single worker lease per event. Stale work cannot commit after retake.
create function bd_commercial_private.claim_billing_events(p_limit integer)
returns setof jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_limit is null or p_limit<1 or p_limit>20 then return;end if;
 return query with chosen as (
 select e.id from bd_commercial_private.billing_event_inbox e where
 (e.status='pending' and e.next_retry_at<=now()) or (e.status='processing' and e.lease_until<=now())
 order by e.next_retry_at,e.received_at limit p_limit for update skip locked
 ), work as (
 update bd_commercial_private.billing_event_inbox e set status='processing',attempts=e.attempts+1,
 lease_id=gen_random_uuid(),lease_until=now()+interval '5 minutes' from chosen where e.id=chosen.id returning e.*
 ) select jsonb_build_object('id',w.id,'kind',w.kind,'resourceId',w.resource_id,'event',w.event_name,'leaseId',w.lease_id,'attempts',w.attempts) from work w;
end $$;

-- Existing provider bindings can be retrieved only by service-only RPC, never
-- by a customer. For an unbound checkout the candidate must be a known order.
create function bd_commercial_private.lookup_billing_order(p_checkout uuid,p_subscription text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',o.id,'ownerId',o.owner_id,'planId',o.plan_id,'period',o.period,'amountCents',o.amount_cents,'firstDueDate',o.first_due_date,
 'state',o.state,'checkoutId',o.checkout_id,'subscriptionId',b.subscription_id,'customerId',b.customer_id,'paymentId',b.payment_id)
 from bd_commercial_private.billing_orders o left join bd_commercial_private.billing_bindings b on b.order_id=o.id
 where o.state='ready' and ((p_checkout is not null and p_subscription is null and o.checkout_id=p_checkout) or
 (p_checkout is null and p_subscription is not null and b.subscription_id=p_subscription));
$$;
create function bd_commercial_private.finish_billing_event(p_event text,p_lease uuid,p_disposition text)
returns text language plpgsql security definer set search_path='' as $$
declare e bd_commercial_private.billing_event_inbox%rowtype;
begin
 if p_disposition is null or p_disposition not in ('retry','review','processed') then return 'invalid';end if;
 select * into e from bd_commercial_private.billing_event_inbox where id=p_event and status='processing' and lease_id=p_lease and lease_until>now() for update;
 if not found then return 'stale_lease';end if;
 update bd_commercial_private.billing_event_inbox set status=case when p_disposition='retry' and e.attempts<12 then 'pending' when p_disposition='processed' then 'processed' else 'review' end,
 next_retry_at=now()+make_interval(mins=>least(360,5*e.attempts)),lease_id=null,lease_until=null where id=p_event;
 return 'finished';
end $$;

-- This command is SERVICE ONLY. It must receive a snapshot produced by fresh
-- authenticated GETs, not a webhook body. The worker's production gate remains
-- hard-disabled, and p_activate=false is the only normal staged path.
create function bd_commercial_private.apply_billing_snapshot(p_event text,p_lease uuid,p_order uuid,p_checkout uuid,p_subscription text,p_customer text,p_payment text,p_state text,p_coverage date,p_checked timestamptz,p_activate boolean)
returns text language plpgsql security definer set search_path='' as $$
declare e bd_commercial_private.billing_event_inbox%rowtype;o bd_commercial_private.billing_orders%rowtype;b bd_commercial_private.billing_bindings%rowtype;
 a uuid;covered timestamptz;payment_state text;found_binding boolean;
begin
 if p_order is null or p_checkout is null or p_subscription is null or p_subscription !~ '^sub_[A-Za-z0-9_-]{1,100}$' or p_customer is null or p_customer !~ '^cus_[A-Za-z0-9_-]{1,100}$' or p_payment is null or p_payment !~ '^pay_[A-Za-z0-9_-]{1,100}$' or
 p_state is null or p_state not in ('verified_candidate','pending','past_due','refunded','canceled','review_required') or p_checked is null or p_checked>clock_timestamp() or p_checked<clock_timestamp()-interval '5 minutes' or p_activate is null then return 'invalid';end if;
 select * into e from bd_commercial_private.billing_event_inbox where id=p_event and status='processing' and lease_id=p_lease and lease_until>now() for update;
 if not found then return 'stale_lease';end if;
 select * into o from bd_commercial_private.billing_orders where id=p_order and checkout_id=p_checkout and state='ready' for update;
 if not found then return 'denied';end if;
 select * into b from bd_commercial_private.billing_bindings where order_id=p_order for update;
 found_binding:=found;
 if found_binding then
  if b.subscription_id<>p_subscription or b.customer_id<>p_customer then return 'binding_conflict';end if;
  if p_checked<=b.checked_at then return 'stale_snapshot';end if;
  if (e.kind='subscription' and e.resource_id<>p_subscription) or e.kind='checkout' then return 'denied';end if;
 else
  -- First binding requires the event payment verified for a known checkout;
  -- unrelated payment events and checkout redirects cannot enroll a customer.
  if p_state<>'verified_candidate' or e.kind<>'payment' or e.resource_id<>p_payment then return 'unmatched';end if;
 end if;
 if e.kind='payment' and e.resource_id<>p_payment and not found_binding then return 'unmatched';end if;
 if p_state='verified_candidate' then
  if p_coverage is null or p_coverage<=(now() at time zone 'America/Sao_Paulo')::date or p_coverage>(now() at time zone 'America/Sao_Paulo')::date+366 then return 'invalid_coverage';end if;
  covered:=p_coverage::timestamp at time zone 'America/Sao_Paulo';
 elsif p_coverage is not null then return 'invalid';end if;
 begin
  insert into bd_commercial_private.billing_bindings(order_id,subscription_id,customer_id,payment_id,state,checked_at,coverage_until)
  values(p_order,p_subscription,p_customer,p_payment,p_state,p_checked,p_coverage)
  on conflict(order_id) do update set payment_id=excluded.payment_id,state=excluded.state,checked_at=excluded.checked_at,coverage_until=excluded.coverage_until;
 exception when unique_violation then return 'binding_conflict';end;
 a:=b.account_id;
 if p_activate and p_state='verified_candidate' and a is null then
  perform 1 from auth.users u where u.id=o.owner_id and u.email_confirmed_at is not null for update;
  if not found or exists(select 1 from public.bd_profiles where user_id=o.owner_id) or exists(select 1 from public.bd_commercial_account_members where user_id=o.owner_id) then return 'owner_conflict';end if;
  a:=o.id;
  -- A newly verified provider subscription is the only onboarding path. Preserve
  -- the legacy boundary and use existing seat/capacity trigger infrastructure.
  insert into public.bd_commercial_accounts(id,plan_id,active,billing_status,provider_environment,verified_at,coverage_until)
  values(a,o.plan_id,true,'paid','production',p_checked,covered);
  insert into public.bd_commercial_account_members(account_id,user_id,role,active) values(a,o.owner_id,'owner',true);
  update bd_commercial_private.billing_bindings set account_id=a where order_id=o.id;
 elsif a is not null and p_activate then
  payment_state:=case p_state when 'verified_candidate' then 'paid' when 'canceled' then 'canceled' when 'refunded' then 'refunded' when 'pending' then 'pending' when 'past_due' then 'past_due' else 'suspended' end;
  -- Never turn a suspended account active or restore a revoked membership.
  update public.bd_commercial_accounts set billing_status=payment_state,provider_environment='production',verified_at=p_checked,coverage_until=covered where id=a;
 end if;
 update bd_commercial_private.billing_event_inbox set status='processed',lease_id=null,lease_until=null where id=p_event;
 return case when a is not null and p_activate then 'applied' else 'recorded' end;
end $$;

-- Daily read-only refresh; coverage is valid only while verification is fresh.
-- Every scheduled pointer uses the same leased inbox. No raw payment data.
create function bd_commercial_private.enqueue_billing_refresh(p_limit integer)
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if p_limit is null or p_limit<1 or p_limit>100 then return 0;end if;
 insert into bd_commercial_private.billing_event_inbox(id,kind,resource_id,event_name)
 select 'refresh_'||b.subscription_id||'_'||to_char(now() at time zone 'UTC','YYYYMMDD'),'subscription',b.subscription_id,'SUBSCRIPTION_RECONCILE'
 from bd_commercial_private.billing_bindings b
 where b.checked_at<now()-interval '24 hours' and b.state<>'canceled'
 order by b.checked_at limit p_limit on conflict(id) do nothing;
 get diagnostics n=row_count;return n;
end $$;
create function public.bd_billing_enqueue_refresh(p_limit integer) returns integer language sql security invoker set search_path='' as $$select bd_commercial_private.enqueue_billing_refresh(p_limit)$$;
revoke all on function bd_commercial_private.enqueue_billing_refresh(integer),public.bd_billing_enqueue_refresh(integer) from public,anon,authenticated,service_role;
grant execute on function bd_commercial_private.enqueue_billing_refresh(integer),public.bd_billing_enqueue_refresh(integer) to service_role;

create function public.bd_billing_claim_events(p_limit integer) returns setof jsonb language sql security invoker set search_path='' as $$select * from bd_commercial_private.claim_billing_events(p_limit)$$;
create function public.bd_billing_lookup_order(p_checkout uuid,p_subscription text) returns jsonb language sql stable security invoker set search_path='' as $$select bd_commercial_private.lookup_billing_order(p_checkout,p_subscription)$$;
create function public.bd_billing_finish_event(p_event text,p_lease uuid,p_disposition text) returns text language sql security invoker set search_path='' as $$select bd_commercial_private.finish_billing_event(p_event,p_lease,p_disposition)$$;
create function public.bd_billing_apply_snapshot(p_event text,p_lease uuid,p_order uuid,p_checkout uuid,p_subscription text,p_customer text,p_payment text,p_state text,p_coverage date,p_checked timestamptz,p_activate boolean) returns text language sql security invoker set search_path='' as $$select bd_commercial_private.apply_billing_snapshot(p_event,p_lease,p_order,p_checkout,p_subscription,p_customer,p_payment,p_state,p_coverage,p_checked,p_activate)$$;
revoke all on function bd_commercial_private.claim_billing_events(integer),bd_commercial_private.lookup_billing_order(uuid,text),bd_commercial_private.finish_billing_event(text,uuid,text),bd_commercial_private.apply_billing_snapshot(text,uuid,uuid,uuid,text,text,text,text,date,timestamptz,boolean),public.bd_billing_claim_events(integer),public.bd_billing_lookup_order(uuid,text),public.bd_billing_finish_event(text,uuid,text),public.bd_billing_apply_snapshot(text,uuid,uuid,uuid,text,text,text,text,date,timestamptz,boolean) from public,anon,authenticated,service_role;
grant execute on function bd_commercial_private.claim_billing_events(integer),bd_commercial_private.lookup_billing_order(uuid,text),bd_commercial_private.finish_billing_event(text,uuid,text),bd_commercial_private.apply_billing_snapshot(text,uuid,uuid,uuid,text,text,text,text,date,timestamptz,boolean),public.bd_billing_claim_events(integer),public.bd_billing_lookup_order(uuid,text),public.bd_billing_finish_event(text,uuid,text),public.bd_billing_apply_snapshot(text,uuid,uuid,uuid,text,text,text,text,date,timestamptz,boolean) to service_role;

-- The read-only resume path derives the order from the authenticated actor
-- supplied by the server, not a browser-provided order ID. Events are used
-- only to suppress a stale payment link, never to confirm access or release
-- an uncertain order. Billing orders remain inaccessible to client roles.
create function bd_commercial_private.current_billing_order(p_owner uuid)
returns jsonb language sql stable security definer set search_path='' as $resume$
 select jsonb_build_object('id',o.id,'ownerId',o.owner_id,'planId',o.plan_id,
 'period',o.period,'amountCents',o.amount_cents,'termsVersion',o.terms_version,
 'createdAt',o.created_at,'state',o.state,'checkoutId',o.checkout_id,
 'terminalEvent',exists(select 1 from bd_commercial_private.billing_event_inbox e
  where e.kind='checkout' and lower(e.resource_id)=o.checkout_id::text and e.event_name in ('CHECKOUT_PAID','CHECKOUT_EXPIRED','CHECKOUT_CANCELED')),
 'bound',exists(select 1 from bd_commercial_private.billing_bindings b where b.order_id=o.id))
 from bd_commercial_private.billing_orders o
 where o.owner_id=p_owner and o.state in ('creating','ready','unknown');
$resume$;
create function public.bd_billing_current_order(p_owner uuid)
returns jsonb language sql stable security invoker set search_path='' as $resume$
 select bd_commercial_private.current_billing_order(p_owner)
$resume$;
revoke all on function bd_commercial_private.current_billing_order(uuid),public.bd_billing_current_order(uuid) from public,anon,authenticated,service_role;
grant execute on function bd_commercial_private.current_billing_order(uuid),public.bd_billing_current_order(uuid) to service_role;

commit;
