-- Disposable PostgreSQL fixture only. Run after commercial Sandbox tests.
\set ON_ERROR_STOP on
create table public.bd_profiles(user_id uuid primary key references auth.users(id),role text,active boolean);
insert into auth.users(id) values ('44444444-4444-4444-8444-444444444444'),('55555555-5555-4555-8555-555555555555'),('66666666-6666-4666-8666-666666666666');
insert into public.bd_profiles values ('11111111-1111-4111-8111-111111111111','admin',true),
 ('22222222-2222-4222-8222-222222222222','client',false);
\ir commercial-account-identity.sql
begin;
set role service_role;
insert into public.bd_commercial_accounts(id,plan_id,active,billing_status,provider_environment,verified_at,coverage_until) values
 ('10000000-0000-4000-8000-000000000001','profissional',true,'paid','production',now(),now()+interval '1 month'),
 ('10000000-0000-4000-8000-000000000002','empresarial',true,'paid','production',now()-interval '49 hours',now()+interval '1 month'),
 ('10000000-0000-4000-8000-000000000003','corporativo',true,'pending',null,null,null),
 ('10000000-0000-4000-8000-000000000004','profissional',true,'paid','production',now()+interval '1 hour',now()+interval '1 month'),
 ('10000000-0000-4000-8000-000000000005','profissional',false,'paid','production',now(),now()+interval '1 month');
insert into public.bd_commercial_account_members(account_id,user_id,role,active) values
 ('10000000-0000-4000-8000-000000000001','33333333-3333-4333-8333-333333333333','owner',true),
 ('10000000-0000-4000-8000-000000000002','44444444-4444-4444-8444-444444444444','member',true),
 ('10000000-0000-4000-8000-000000000003','44444444-4444-4444-8444-444444444444','viewer',true),
 ('10000000-0000-4000-8000-000000000004','44444444-4444-4444-8444-444444444444','owner',true),
 ('10000000-0000-4000-8000-000000000005','44444444-4444-4444-8444-444444444444','manager',true),
 ('10000000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','owner',true),
 ('10000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','owner',true),
 ('10000000-0000-4000-8000-000000000001','55555555-5555-4555-8555-555555555555','viewer',false);
do $$ begin
 begin
 insert into public.bd_commercial_accounts(id,plan_id,active,billing_status,provider_environment,verified_at,coverage_until)
 values ('10000000-0000-4000-8000-000000000006','profissional',true,'paid','sandbox',now(),now()+interval '1 month');
 raise exception 'sandbox payment admitted';
 exception when check_violation then null;end;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$ declare j jsonb:=public.bd_commercial_my_account_status();begin
 if j->>'status'<>'account_only' or j->>'operationalAccessGranted'<>'false' or
    jsonb_array_length(j->'memberships')<>1 or
    j#>>'{memberships,0,billingState}'<>'verified' or j#>>'{memberships,0,role}'<>'owner'
 then raise exception 'wrong commercial identity: %',j;end if;
 begin perform * from public.bd_commercial_accounts;
 raise exception 'direct table access allowed';exception when insufficient_privilege then null;end;
 begin update public.bd_commercial_account_members set role='owner';
 raise exception 'direct membership update allowed';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
do $$ declare j jsonb:=public.bd_commercial_my_account_status();begin
 if jsonb_array_length(j->'memberships')<>4 or j#>>'{memberships,0,billingState}'<>'review_required' or
    j#>>'{memberships,1,billingState}'<>'pending' or j#>>'{memberships,2,billingState}'<>'review_required' or
    j#>>'{memberships,3,billingState}'<>'suspended' or j->>'operationalAccessGranted'<>'false'
 then raise exception 'stale, future or disabled state: %',j;end if;
end $$;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ begin
 if public.bd_commercial_my_account_status()->>'status'<>'existing_profile' then raise exception 'legacy admin override';end if;
end $$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin
 if public.bd_commercial_my_account_status()->>'status'<>'existing_profile' then raise exception 'inactive profile bypass';end if;
end $$;
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
do $$ begin
 if public.bd_commercial_my_account_status()->>'status'<>'not_enrolled' then raise exception 'inactive membership visible';end if;
end $$;
select set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
do $$ begin
 if public.bd_commercial_my_account_status()->>'status'<>'not_enrolled' then raise exception 'unrelated user visible';end if;
end $$;
reset role;
set role anon;
do $$ begin
 begin perform public.bd_commercial_my_account_status();
 raise exception 'anonymous execution permitted';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
