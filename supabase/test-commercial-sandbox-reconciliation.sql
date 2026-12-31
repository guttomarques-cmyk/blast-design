-- Run only after both disposable ledger/lifecycle fixtures.
\set ON_ERROR_STOP on
\ir commercial-sandbox-reconciliation.sql
set role service_role;
do $$
declare a uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; b uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 u uuid:='11111111-1111-4111-8111-111111111111'; v uuid:='22222222-2222-4222-8222-222222222222';
 day date:=(now() at time zone 'America/Sao_Paulo')::date;
 lease uuid; nextlease uuid; leaseb uuid; result text; snapshot jsonb; stamp timestamptz; n int;
begin
 -- Existing unmatched event persisted by lifecycle fixture is retryable.
 select x.lease_id into lease from public.bd_sb_claim_events(1,'evt10') x;
 if lease is null then raise exception 'pending event not claimed';end if;
 if exists(select 1 from public.bd_sb_claim_events(1,'evt10')) then raise exception 'double claim';end if;
 if public.bd_sb_finish_event('evt10',pg_catalog.gen_random_uuid(),'retry') then raise exception 'wrong lease accepted';end if;
 if not public.bd_sb_finish_event('evt10',lease,'unmatched') then raise exception 'retry not recorded';end if;
 if exists(select 1 from public.bd_sb_claim_events(1,'evt10')) then raise exception 'backoff ignored';end if;
 update public.bd_sb_events set next_attempt_at=clock_timestamp()-interval '1 second' where id='evt10';
 select x.lease_id into nextlease from public.bd_sb_claim_events(1,'evt10') x;
 if nextlease is null or nextlease=lease then raise exception 'new lease expected';end if;
 update public.bd_sb_events set lease_until=clock_timestamp()-interval '1 second' where id='evt10';
 select x.lease_id into lease from public.bd_sb_claim_events(1,'evt10') x;
 if lease is null or lease=nextlease then raise exception 'expired claim did not recover';end if;
 if public.bd_sb_finish_event('evt10',nextlease,'done') then raise exception 'stale lease finished new claim';end if;
 if not public.bd_sb_finish_event('evt10',lease,'applied') then raise exception 'finish failed';end if;
 if exists(select 1 from public.bd_sb_events where id='evt10' and processed_at is not null) then raise exception 'ack fabricated application';end if;

 -- Standalone creations are auditable, terminal, and cannot affect subscriptions.
 perform public.bd_sb_enqueue('evt_standalone','payment','pay_standalone','PAYMENT_CREATED');
 select x.lease_id into lease from public.bd_sb_claim_events(1,'evt_standalone') x;
 if lease is null then raise exception 'standalone claim absent';end if;
 if public.bd_sb_finish_event('evt_standalone',pg_catalog.gen_random_uuid(),'ignored_non_recurring') then raise exception 'wrong lease ignored event';end if;
 if not public.bd_sb_finish_event('evt_standalone',lease,'ignored_non_recurring') then raise exception 'standalone not disposed';end if;
 if not exists(select 1 from public.bd_sb_events e where e.id='evt_standalone' and e.processed_at is not null and e.result='ignored_non_recurring' and e.last_outcome='ignored_non_recurring' and e.lease_id is null) then raise exception 'standalone audit absent';end if;
 if public.bd_sb_enqueue('evt_standalone','payment','pay_standalone','PAYMENT_CREATED')<>'done' then raise exception 'standalone duplicate not idempotent';end if;
 if exists(select 1 from public.bd_sb_payments where id='pay_standalone') then raise exception 'standalone changed ledger';end if;
 -- An overdue event is terminal only for a previously verified standalone resource.
 perform public.bd_sb_enqueue('evt_standalone_overdue','payment','pay_standalone','PAYMENT_OVERDUE');
 select x.lease_id into lease from public.bd_sb_claim_events(1,'evt_standalone_overdue') x;
 if lease is null then raise exception 'overdue claim absent';end if;
 if public.bd_sb_finish_event('evt_standalone_overdue',pg_catalog.gen_random_uuid(),'ignored_non_recurring') then raise exception 'overdue wrong lease accepted';end if;
 if not public.bd_sb_finish_event('evt_standalone_overdue',lease,'ignored_non_recurring') then raise exception 'standalone overdue not disposed';end if;
 if not exists(select 1 from public.bd_sb_events where id='evt_standalone_overdue' and processed_at is not null and result='ignored_non_recurring') then raise exception 'overdue audit absent';end if;
 if public.bd_sb_enqueue('evt_standalone_overdue','payment','pay_standalone','PAYMENT_OVERDUE')<>'done' then raise exception 'overdue not idempotent';end if;
 if exists(select 1 from public.bd_sb_payments where id='pay_standalone') then raise exception 'overdue modified ledger';end if;
 perform public.bd_sb_enqueue('evt_unknown_overdue','payment','pay_unverified','PAYMENT_OVERDUE');
 select x.lease_id into lease from public.bd_sb_claim_events(1,'evt_unknown_overdue') x;
 if public.bd_sb_finish_event('evt_unknown_overdue',lease,'ignored_non_recurring') then raise exception 'unknown overdue skipped';end if;
 if exists(select 1 from public.bd_sb_events where id='evt_unknown_overdue' and processed_at is not null) then raise exception 'unknown overdue processed';end if;
 perform public.bd_sb_enqueue('evt_bound_overdue','payment','pay_a','PAYMENT_OVERDUE');
 select x.lease_id into lease from public.bd_sb_claim_events(1,'evt_bound_overdue') x;
 if public.bd_sb_finish_event('evt_bound_overdue',lease,'ignored_non_recurring') then raise exception 'bound overdue skipped';end if;

 perform public.bd_sb_enqueue('evt_bound','payment','pay_a','PAYMENT_CREATED');
 select x.lease_id into lease from public.bd_sb_claim_events(1,'evt_bound') x;
 if public.bd_sb_finish_event('evt_bound',lease,'ignored_non_recurring') then raise exception 'bound payment skipped';end if;
 if exists(select 1 from public.bd_sb_events where id='evt_bound' and processed_at is not null) then raise exception 'bound event marked processed';end if;
 perform public.bd_sb_enqueue('evt_subscription_guard','subscription','sub_a','SUBSCRIPTION_CREATED');
 select x.lease_id into lease from public.bd_sb_claim_events(1,'evt_subscription_guard') x;
 if public.bd_sb_finish_event('evt_subscription_guard',lease,'ignored_non_recurring') then raise exception 'subscription skipped';end if;

 -- Periodic refresh detects paid cycle and a missed renewal; cannot cross tenant.
 select x.reconcile_lease into lease from public.bd_sb_claim_tenants(2) x where x.id=a;
 -- SQL returns and claims both rows, even if the outer query filters to one.
 select reconcile_lease into leaseb from public.bd_sb_tenants where id=b;
 if lease is null or leaseb is null then raise exception 'tenant claim failed';end if;
 if exists(select 1 from public.bd_sb_claim_tenants(2)) then raise exception 'tenant double claim';end if;
 snapshot:=jsonb_build_array(
   jsonb_build_object('id','pay_a','due_date',day-30,'amount_cents',19990,'paid',true),
   jsonb_build_object('id','pay_renew','due_date',day,'amount_cents',19990,'paid',true));
 stamp:=clock_timestamp();
 if public.bd_sb_apply_reconciliation(a,leaseb,'sub_a',true,19990,'MONTHLY',snapshot,stamp)<>'unmatched' then raise exception 'wrong lease';end if;
 if public.bd_sb_apply_reconciliation(a,lease,'sub_b',true,19990,'MONTHLY',snapshot,stamp)<>'unmatched' then raise exception 'cross subscription';end if;
 if public.bd_sb_apply_reconciliation(a,lease,'sub_a',true,19990,'MONTHLY',snapshot,stamp-interval '1 minute')<>'stale' then raise exception 'old observation';end if;
 begin
  perform public.bd_sb_apply_reconciliation(a,lease,'sub_a',true,19990,'MONTHLY',jsonb_build_array(
      jsonb_build_object('id','pay_b','due_date',day,'amount_cents',19990,'paid',true)),stamp);
  raise exception 'cross-tenant payment accepted' using errcode='XX000';
 exception when raise_exception then null;end;
 if public.bd_sb_apply_reconciliation(a,lease,'sub_a',true,19990,'MONTHLY',snapshot,stamp)<>'applied' then raise exception 'refresh failed';end if;
 if not public.bd_sb_can_use(a,u) or public.bd_sb_can_use(a,v) or public.bd_sb_can_use(b,v) then raise exception 'renewal recovery/isolation';end if;
 if exists(select 1 from public.bd_sb_claim_tenants(2)) then raise exception 'refresh interval ignored';end if;

 -- Missing subscription must deactivate access without rewriting the legitimate paid history.
 update public.bd_sb_tenants set reconcile_after=clock_timestamp()-interval '1 second' where id=a;
 select x.reconcile_lease into lease from public.bd_sb_claim_tenants(1) x;
 if public.bd_sb_apply_reconciliation(a,lease,'sub_a',false,null,null,null,clock_timestamp())<>'applied' then raise exception 'missing subscription';end if;
 if public.bd_sb_can_use(a,u) or (select count(*) from public.bd_sb_payments where tenant_id=a and paid)<>2 then raise exception 'missing subscription retained access or erased payment history';end if;
 -- Complete lists can revoke previously paid records. A failed refresh does not
 -- mark stale data as freshly verified; it merely schedules a retry.
 update public.bd_sb_tenants set reconcile_after=clock_timestamp()-interval '1 second' where id=a;
 select x.reconcile_lease into lease from public.bd_sb_claim_tenants(1) x;
 if public.bd_sb_apply_reconciliation(a,lease,'sub_a',true,19990,'MONTHLY','[]'::jsonb,clock_timestamp())<>'applied' then raise exception 'empty complete list';end if;
 if public.bd_sb_can_use(a,u) then raise exception 'missing current payment retained access';end if;
 if not public.bd_sb_fail_reconciliation(b,leaseb,'retry') then raise exception 'retry failure';end if;
 if exists(select 1 from public.bd_sb_claim_tenants(2)) then raise exception 'failed tenant backoff ignored';end if;
 if (public.bd_sb_reconciliation_health()->>'retry_events')::int<1 then raise exception 'missing retry health';end if;
end $$;
reset role;
set role authenticated;
do $$ begin
 begin
  perform * from public.bd_sb_claim_events(1,null);
  raise exception 'client can claim service event';
 exception when insufficient_privilege then null;end;
 begin
  perform public.bd_sb_reconciliation_health();
  raise exception 'client sees service diagnostics';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
select 'shadow reconciliation: retry, leases, recovery, isolation and revocation passed' as result;
