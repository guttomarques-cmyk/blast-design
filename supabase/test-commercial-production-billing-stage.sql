\set ON_ERROR_STOP on
-- Run only against scratch PostgreSQL, never the official or Sandbox database.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to anon,authenticated,service_role;
grant execute on function auth.uid() to anon,authenticated,service_role;
create table public.bd_profiles(user_id uuid primary key references auth.users,active boolean,role text);
\ir deployments/20261227223140_commercial_account_project_foundation_dormant.sql
\ir commercial-production-billing-stage.sql
\ir commercial-production-reconciliation-stage.sql
begin;
insert into auth.users(id,email_confirmed_at) values(md5('order-owner')::uuid,now()),(md5('other-owner')::uuid,now()),(md5('legacy')::uuid,now()),(md5('unconfirmed')::uuid,null);
insert into public.bd_profiles values(md5('legacy')::uuid,true,'admin');
set local role service_role;
do $$ declare a uuid:=md5('order-owner')::uuid;b uuid:=md5('other-owner')::uuid;x uuid:=md5('order-a')::uuid;y uuid:=md5('order-b')::uuid;c uuid:=md5('checkout')::uuid;
begin
 if public.bd_billing_reserve_order(x,a,'profissional','annual','fixture-v1')<>'reserved' then raise exception 'first reservation';end if;
 if public.bd_billing_current_order(a)->>'id' is distinct from x::text or public.bd_billing_current_order(b) is not null then raise exception 'owner scoped current lookup';end if;
 if public.bd_billing_reserve_order(x,a,'profissional','annual','fixture-v1')<>'existing' then raise exception 'idempotent reservation';end if;
 if public.bd_billing_reserve_order(x,b,'profissional','annual','fixture-v1')<>'conflict' then raise exception 'foreign reservation';end if;
 if public.bd_billing_reserve_order(y,a,'profissional','monthly','fixture-v1')<>'open_order' then raise exception 'duplicate open order';end if;
 if public.bd_billing_reserve_order(y,md5('legacy')::uuid,'profissional','monthly','fixture-v1')<>'denied' then raise exception 'legacy enrollment';end if;
 if public.bd_billing_reserve_order(y,md5('unconfirmed')::uuid,'profissional','monthly','fixture-v1')<>'denied' then raise exception 'unconfirmed enrollment';end if;
 if public.bd_billing_record_checkout(x,b,c)<>'denied' then raise exception 'cross-owner checkout';end if;
 if public.bd_billing_record_checkout(x,a,null)<>'unknown' then raise exception 'unknown checkout';end if;
 if public.bd_billing_reserve_order(y,a,'profissional','monthly','fixture-v1')<>'open_order' then raise exception 'uncertain checkout retry';end if;
 if public.bd_billing_record_checkout(x,a,c)<>'ready' or public.bd_billing_record_checkout(x,a,c)<>'existing' then raise exception 'verified checkout result';end if;
 if public.bd_billing_reserve_order(y,b,'empresarial','monthly','fixture-v1')<>'reserved' or public.bd_billing_record_checkout(y,b,c)<>'conflict' then raise exception 'duplicate provider ID';end if;
 if public.bd_billing_receive_event('evt_test','payment','pay_fixture','PAYMENT_RECEIVED')<>'received' then raise exception 'event receipt';end if;
 if public.bd_billing_receive_event('evt_test','payment','pay_fixture','PAYMENT_RECEIVED')<>'duplicate' then raise exception 'event duplicate';end if;
 if public.bd_billing_receive_event('evt_test','payment','pay_other','PAYMENT_RECEIVED')<>'conflict' then raise exception 'event conflict';end if;
 if public.bd_billing_current_order(a)->>'terminalEvent' is distinct from 'false' then raise exception 'unexpected terminal event';end if;
 if public.bd_billing_receive_event('evt_bad','subscription','pay_fixture','PAYMENT_RECEIVED')<>'invalid' then raise exception 'event shape';end if;
 begin perform * from bd_commercial_private.billing_orders;raise exception 'direct service table exposed';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role authenticated;
do $$ begin
 begin perform public.bd_billing_reserve_order(md5('fake')::uuid,md5('order-owner')::uuid,'profissional','monthly','fixture-v1');raise exception 'authenticated reserve exposed';exception when insufficient_privilege then null;end;
 begin perform public.bd_billing_current_order(md5('order-owner')::uuid);raise exception 'authenticated resume exposed';exception when insufficient_privilege then null;end;
 begin perform public.bd_billing_receive_event('evt_fake','payment','pay_fixture','PAYMENT_RECEIVED');raise exception 'authenticated event exposed';exception when insufficient_privilege then null;end;
 begin perform * from bd_commercial_private.billing_event_inbox;raise exception 'authenticated inbox exposed';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role anon;
do $$ begin
 begin perform public.bd_billing_record_checkout(md5('order-a')::uuid,md5('order-owner')::uuid,md5('checkout')::uuid);raise exception 'anonymous checkout exposed';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$ begin
 if (select count(*) from bd_commercial_private.billing_orders)<>2 or (select count(*) from bd_commercial_private.billing_event_inbox)<>1 then raise exception 'dedup counts';end if;
 if (select amount_cents from bd_commercial_private.billing_orders where id=md5('order-a')::uuid)<>203898 then raise exception 'incorrect annual price';end if;
 if exists(select 1 from public.bd_commercial_accounts) or exists(select 1 from public.bd_commercial_account_members) then raise exception 'financial stage granted access';end if;
end $$;
-- The next operations are ONLY disposable fixtures. Dry-run reconciliation never
-- enrolls; explicit fixture activation is then tested and reversed by rollback.
set local role service_role;
do $$ declare a uuid:=md5('order-owner')::uuid; o uuid:=md5('order-a')::uuid;c uuid:=md5('checkout')::uuid;j jsonb;l uuid;cov date:=(now() at time zone 'America/Sao_Paulo')::date+30;
begin
 if public.bd_billing_lookup_order(c,null)->>'ownerId' is distinct from a::text then raise exception 'lookup';end if;
 if public.bd_billing_receive_event('evt_candidate','payment','pay_candidate','PAYMENT_CONFIRMED')<>'received' then raise exception 'candidate receipt';end if;
 select v into j from public.bd_billing_claim_events(20) v where v->>'id'='evt_candidate'; l:=(j->>'leaseId')::uuid;
 if l is null then raise exception 'candidate claim';end if;
 if public.bd_billing_apply_snapshot('evt_candidate',gen_random_uuid(),o,c,'sub_fixture','cus_fixture','pay_candidate','verified_candidate',cov,now()-interval '3 seconds',false)<>'stale_lease' then raise exception 'stale lease';end if;
 if public.bd_billing_apply_snapshot('evt_candidate',l,o,c,'sub_fixture','cus_fixture','pay_candidate','verified_candidate',cov,now()-interval '3 seconds',false)<>'recorded' then raise exception 'candidate not recorded';end if;
 if public.bd_billing_lookup_order(null,'sub_fixture')->>'id' is distinct from o::text then raise exception 'binding lookup';end if;
 if exists(select 1 from public.bd_commercial_accounts) then raise exception 'dry-run granted access';end if;
 if public.bd_billing_current_order(a)->>'bound' is distinct from 'true' then raise exception 'bound order resume not blocked';end if;
 if public.bd_billing_receive_event('evt_renewal','subscription','sub_fixture','SUBSCRIPTION_UPDATED')<>'received' then raise exception 'renewal receipt';end if;
 select v into j from public.bd_billing_claim_events(20) v where v->>'id'='evt_renewal'; l:=(j->>'leaseId')::uuid;
 if public.bd_billing_apply_snapshot('evt_renewal',l,o,c,'sub_other','cus_fixture','pay_candidate','verified_candidate',cov,now()-interval '2 seconds',true)<>'binding_conflict' then raise exception 'subscription substitution';end if;
 if public.bd_billing_apply_snapshot('evt_renewal',l,o,c,'sub_fixture','cus_fixture','pay_candidate','verified_candidate',cov,now()-interval '2 seconds',true)<>'applied' then raise exception 'synthetic provisioning failed';end if;
 if not exists(select 1 from public.bd_commercial_accounts where id=o and billing_status='paid' and plan_id='profissional') or not exists(select 1 from public.bd_commercial_account_members where account_id=o and user_id=a and role='owner' and active) then raise exception 'synthetic owner enrollment';end if;
 if public.bd_billing_receive_event('evt_cancel','subscription','sub_fixture','SUBSCRIPTION_DELETED')<>'received' then raise exception 'cancel receipt';end if;
 select v into j from public.bd_billing_claim_events(20) v where v->>'id'='evt_cancel'; l:=(j->>'leaseId')::uuid;
 if public.bd_billing_apply_snapshot('evt_cancel',l,o,c,'sub_fixture','cus_fixture','pay_candidate','canceled',null,now()-interval '1 second',true)<>'applied' then raise exception 'cancel apply';end if;
 if not exists(select 1 from public.bd_commercial_accounts where id=o and billing_status='canceled' and coverage_until is null) then raise exception 'cancel not revoked';end if;
 if public.bd_billing_receive_event('evt_terminal','checkout',upper(c::text),'CHECKOUT_CANCELED')<>'received' then raise exception 'terminal receipt';end if;
 if public.bd_billing_current_order(a)->>'terminalEvent' is distinct from 'true' then raise exception 'terminal order resume not blocked';end if;
end $$;
-- Independently verify first-payment enrollment and replay protection.
do $$ declare a uuid:=md5('other-owner')::uuid;o uuid:=md5('order-b')::uuid;c uuid:=md5('checkout-b')::uuid;j jsonb;l uuid;cov date:=(now() at time zone 'America/Sao_Paulo')::date+30;
begin
 if public.bd_billing_record_checkout(o,a,c)<>'ready' then raise exception 'second checkout';end if;
 if public.bd_billing_receive_event('evt_first_paid','payment','pay_second','PAYMENT_CONFIRMED')<>'received' then raise exception 'first paid receipt';end if;
 select v into j from public.bd_billing_claim_events(20) v where v->>'id'='evt_first_paid'; l:=(j->>'leaseId')::uuid;
 if l is null then raise exception 'first paid claim';end if;
 if public.bd_billing_apply_snapshot('evt_first_paid',l,o,c,'sub_second','cus_second','pay_second','verified_candidate',cov,now()-interval '1 second',true)<>'applied' then raise exception 'first payment did not enroll owner';end if;
 if public.bd_billing_receive_event('evt_first_paid','payment','pay_second','PAYMENT_CONFIRMED')<>'duplicate' then raise exception 'duplicate notification';end if;
 if public.bd_billing_apply_snapshot('evt_first_paid',l,o,c,'sub_second','cus_second','pay_second','verified_candidate',cov,now()-interval '1 second',true)<>'stale_lease' then raise exception 'replayed activation';end if;
 if (select count(*) from public.bd_commercial_account_members where user_id=a and role='owner' and active)<>1 then raise exception 'duplicate owner membership';end if;
end $$;
reset role;
set local role authenticated;
do $$ begin
 perform set_config('request.jwt.claim.sub',md5('other-owner')::uuid::text,true);
 if public.bd_commercial_my_account_status()->'memberships'->0->>'accountId' is distinct from md5('order-b')::uuid::text then raise exception 'wrong owner account';end if;
 if public.bd_commercial_my_account_status()->'memberships'->0->>'billingState' is distinct from 'verified' then raise exception 'verified enrollment not visible to owner';end if;
 if public.bd_commercial_project_request(md5('order-a')::uuid,'list')->>'status' is distinct from 'denied' then raise exception 'cross account access';end if;
 begin perform public.bd_billing_claim_events(1);raise exception 'authenticated lease exposed';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',md5('order-owner')::uuid::text,true);
 if public.bd_commercial_project_request(md5('order-a')::uuid,'create',md5('fixture-project')::uuid,'Project') ->>'status' is distinct from 'denied' then raise exception 'canceled access not revoked';end if;
end $$;
reset role;
rollback;
