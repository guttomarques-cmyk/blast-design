-- Dormant production order and webhook inbox. Apply only after review and a
-- disposable database test. Does not create accounts, change access or process money.
begin;
set local lock_timeout='5s';
create table bd_commercial_private.billing_orders (
 id uuid primary key,
 owner_id uuid not null references auth.users(id) on delete restrict,
 plan_id text not null check(plan_id in ('profissional','empresarial','corporativo')),
 period text not null check(period in ('monthly','annual')),
 amount_cents integer not null,
 terms_version text not null check(terms_version ~ '^[A-Za-z0-9._-]{1,80}$'),
 accepted_at timestamptz not null default now(),
 first_due_date date not null,
 state text not null default 'creating' check(state in ('creating','ready','unknown','closed')),
 checkout_id uuid unique,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint billing_quote check(amount_cents=case plan_id
  when 'profissional' then case period when 'monthly' then 19990 else 203898 end
  when 'empresarial' then case period when 'monthly' then 79990 else 815898 end
  when 'corporativo' then case period when 'monthly' then 249990 else 2549898 end end),
 constraint billing_checkout_shape check((state='ready' and checkout_id is not null) or state='closed' or (state in ('creating','unknown') and checkout_id is null))
);
-- An uncertain provider response is NOT a failed attempt; it retains the lock.
create unique index billing_one_open_per_owner on bd_commercial_private.billing_orders(owner_id) where state in ('creating','ready','unknown');
create table bd_commercial_private.billing_event_inbox (
 id text primary key check(id ~ '^[A-Za-z0-9_&-]{1,200}$'),
 kind text not null check(kind in ('payment','subscription','checkout')),
 resource_id text not null check(length(resource_id) between 1 and 105),
 event_name text not null check(event_name ~ '^(PAYMENT|SUBSCRIPTION|CHECKOUT)_[A-Z_]{1,80}$'),
 received_at timestamptz not null default now(),
 status text not null default 'pending' check(status in ('pending','processing','processed','review')),
 attempts integer not null default 0 check(attempts>=0),
 next_retry_at timestamptz not null default now(),
 lease_id uuid,
 lease_until timestamptz,
 constraint billing_lease_shape check((status='processing')=(lease_id is not null and lease_until is not null)),
 constraint billing_event_kind check(
 (kind='payment' and resource_id ~ '^pay_[A-Za-z0-9_-]{1,100}$' and event_name like 'PAYMENT_%') or
 (kind='subscription' and resource_id ~ '^sub_[A-Za-z0-9_-]{1,100}$' and event_name like 'SUBSCRIPTION_%') or
 (kind='checkout' and resource_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' and event_name like 'CHECKOUT_%'))
);
alter table bd_commercial_private.billing_orders enable row level security;
alter table bd_commercial_private.billing_event_inbox enable row level security;
revoke all on bd_commercial_private.billing_orders,bd_commercial_private.billing_event_inbox from public,anon,authenticated,service_role;

-- Backend-only API. The future checkout endpoint must authenticate the actor,
-- validate the published terms version, and use this reservation BEFORE any POST.
create function bd_commercial_private.reserve_billing_order(p_id uuid,p_owner uuid,p_plan text,p_period text,p_terms text)
returns text language plpgsql security definer set search_path='' as $$
declare amount integer; old bd_commercial_private.billing_orders%rowtype;
begin
 if p_id is null or p_owner is null or p_plan not in ('profissional','empresarial','corporativo') or p_plan is null or
 p_period not in ('monthly','annual') or p_period is null or p_terms is null or p_terms !~ '^[A-Za-z0-9._-]{1,80}$' then return 'invalid';end if;
 -- Lock the actor row and verify the confirmed identity; existing legacy profiles
 -- or existing commercial memberships must not enroll through a second sale.
 perform 1 from auth.users u where u.id=p_owner and u.email_confirmed_at is not null for update;
 if not found or exists(select 1 from public.bd_profiles p where p.user_id=p_owner)
 or exists(select 1 from public.bd_commercial_account_members m where m.user_id=p_owner) then return 'denied';end if;
 select * into old from bd_commercial_private.billing_orders where id=p_id;
 if found then
  if old.owner_id=p_owner and old.plan_id=p_plan and old.period=p_period and old.terms_version=p_terms then return 'existing';end if;
  return 'conflict';
 end if;
 if exists(select 1 from bd_commercial_private.billing_orders o where o.owner_id=p_owner and o.state in ('creating','ready','unknown')) then return 'open_order';end if;
 amount:=case p_plan when 'profissional' then case p_period when 'monthly' then 19990 else 203898 end
 when 'empresarial' then case p_period when 'monthly' then 79990 else 815898 end
 else case p_period when 'monthly' then 249990 else 2549898 end end;
 insert into bd_commercial_private.billing_orders(id,owner_id,plan_id,period,amount_cents,terms_version,first_due_date)
 values(p_id,p_owner,p_plan,p_period,amount,p_terms,(now() at time zone 'America/Sao_Paulo')::date)
 on conflict do nothing;
 if found then return 'reserved';end if;
 return 'conflict';
end $$;

-- The private result can move only from creating/unknown to ready (verified
-- provider response) or from creating to unknown. No blind retries or releases.
create function bd_commercial_private.record_billing_checkout(p_id uuid,p_owner uuid,p_checkout uuid)
returns text language plpgsql security definer set search_path='' as $$
declare o bd_commercial_private.billing_orders%rowtype;
begin
 if p_id is null or p_owner is null then return 'invalid';end if;
 select * into o from bd_commercial_private.billing_orders where id=p_id and owner_id=p_owner for update;
 if not found then return 'denied';end if;
 if o.state='ready' and p_checkout is not null and o.checkout_id=p_checkout then return 'existing';end if;
 if o.state not in ('creating','unknown') then return 'conflict';end if;
 if p_checkout is null then
  if o.state='unknown' then return 'existing';end if;
  update bd_commercial_private.billing_orders set state='unknown',updated_at=clock_timestamp() where id=p_id;
  return 'unknown';
 end if;
 begin
  update bd_commercial_private.billing_orders set state='ready',checkout_id=p_checkout,updated_at=clock_timestamp() where id=p_id;
 exception when unique_violation then return 'conflict';end;
 return 'ready';
end $$;

-- Owner-scoped read after reservation; never returns other owners or provider data.
create function bd_commercial_private.billing_order_status(p_id uuid,p_owner uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',o.id,'ownerId',o.owner_id,'planId',o.plan_id,'period',o.period,'amountCents',o.amount_cents,
 'firstDueDate',o.first_due_date,'createdAt',o.created_at,'state',o.state,'checkoutId',o.checkout_id)
 from bd_commercial_private.billing_orders o where o.id=p_id and o.owner_id=p_owner;
$$;

-- Event payloads are never stored. The unique event ID detects duplicates;
-- a conflicting pointer is never acknowledged as a successful duplicate.
create function bd_commercial_private.receive_billing_event(p_id text,p_kind text,p_resource text,p_event text)
returns text language plpgsql security definer set search_path='' as $$
declare e bd_commercial_private.billing_event_inbox%rowtype;
begin
 begin
  insert into bd_commercial_private.billing_event_inbox(id,kind,resource_id,event_name)
  values(p_id,p_kind,p_resource,p_event) on conflict(id) do nothing;
 exception when check_violation or not_null_violation then return 'invalid';end;
 if found then return 'received';end if;
 select * into e from bd_commercial_private.billing_event_inbox where id=p_id;
 if e.kind=p_kind and e.resource_id=p_resource and e.event_name=p_event then return 'duplicate';end if;
 return 'conflict';
end $$;

-- Public-schema wrappers are invoker; only service_role can execute them and the
-- corresponding private functions. No authenticated or anonymous direct access.
grant usage on schema bd_commercial_private to service_role;
create function public.bd_billing_reserve_order(p_id uuid,p_owner uuid,p_plan text,p_period text,p_terms text)
returns text language sql security invoker set search_path='' as $$select bd_commercial_private.reserve_billing_order(p_id,p_owner,p_plan,p_period,p_terms)$$;
create function public.bd_billing_record_checkout(p_id uuid,p_owner uuid,p_checkout uuid)
returns text language sql security invoker set search_path='' as $$select bd_commercial_private.record_billing_checkout(p_id,p_owner,p_checkout)$$;
create function public.bd_billing_receive_event(p_id text,p_kind text,p_resource text,p_event text)
returns text language sql security invoker set search_path='' as $$select bd_commercial_private.receive_billing_event(p_id,p_kind,p_resource,p_event)$$;
create function public.bd_billing_order_status(p_id uuid,p_owner uuid)
returns jsonb language sql stable security invoker set search_path='' as $$select bd_commercial_private.billing_order_status(p_id,p_owner)$$;
revoke all on function bd_commercial_private.billing_order_status(uuid,uuid),public.bd_billing_order_status(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function bd_commercial_private.billing_order_status(uuid,uuid),public.bd_billing_order_status(uuid,uuid) to service_role;
revoke all on function bd_commercial_private.reserve_billing_order(uuid,uuid,text,text,text),bd_commercial_private.record_billing_checkout(uuid,uuid,uuid),bd_commercial_private.receive_billing_event(text,text,text,text),public.bd_billing_reserve_order(uuid,uuid,text,text,text),public.bd_billing_record_checkout(uuid,uuid,uuid),public.bd_billing_receive_event(text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function bd_commercial_private.reserve_billing_order(uuid,uuid,text,text,text),bd_commercial_private.record_billing_checkout(uuid,uuid,uuid),bd_commercial_private.receive_billing_event(text,text,text,text),public.bd_billing_reserve_order(uuid,uuid,text,text,text),public.bd_billing_record_checkout(uuid,uuid,uuid),public.bd_billing_receive_event(text,text,text,text) to service_role;
commit;
