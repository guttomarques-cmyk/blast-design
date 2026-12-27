-- Disposable PostgreSQL only; depends on commercial account identity fixture.
\set ON_ERROR_STOP on
\ir commercial-account-capacity.sql
begin;
-- All IDs are synthetic. No external billing or operational resource is invoked.
insert into auth.users(id) select md5('capacity-user-'||i)::uuid from generate_series(1,52) i;
set role service_role;
insert into public.bd_commercial_accounts(id,plan_id,active,billing_status,provider_environment,verified_at,coverage_until) values
 ('20000000-0000-4000-8000-000000000001','profissional',true,'paid','production',now(),now()+interval '1 month'),
 ('20000000-0000-4000-8000-000000000002','empresarial',true,'paid','production',now(),now()+interval '1 month'),
 ('20000000-0000-4000-8000-000000000003','corporativo',true,'paid','production',now(),now()+interval '1 month'),
 ('20000000-0000-4000-8000-000000000004','profissional',true,'pending',null,null,null),
 ('20000000-0000-4000-8000-000000000005','profissional',true,'paid','production',now()-interval '49 hours',now()+interval '1 month');
do $$ declare
 a uuid:='20000000-0000-4000-8000-000000000001';b uuid:='20000000-0000-4000-8000-000000000002';c uuid:='20000000-0000-4000-8000-000000000003';d uuid:='20000000-0000-4000-8000-000000000004';e uuid:='20000000-0000-4000-8000-000000000005';
 owner uuid:=md5('capacity-user-1')::uuid;other_user uuid:=md5('capacity-user-2')::uuid;
 i int; k uuid;
begin
 insert into public.bd_commercial_account_members values(a,owner,'owner',true);
 insert into public.bd_commercial_account_members values(a,other_user,'member',false);
 begin update public.bd_commercial_account_members set active=true where account_id=a and user_id=other_user;
 raise exception 'professional seat cap';exception when check_violation then null;end;
 insert into public.bd_commercial_account_members values(b,owner,'owner',true);
 for i in 2..10 loop insert into public.bd_commercial_account_members values(b,md5('capacity-user-'||i)::uuid,case when i=2 then 'viewer' when i=3 then 'member' else 'manager' end,true);end loop;
 begin insert into public.bd_commercial_account_members values(b,md5('capacity-user-11')::uuid,'member',true);
 raise exception 'business seat cap';exception when check_violation then null;end;
 insert into public.bd_commercial_account_members values(c,owner,'owner',true);
 for i in 2..50 loop insert into public.bd_commercial_account_members values(c,md5('capacity-user-'||i)::uuid,'member',true);end loop;
 begin insert into public.bd_commercial_account_members values(c,md5('capacity-user-51')::uuid,'member',true);
 raise exception 'corporate seat cap';exception when check_violation then null;end;
 begin update public.bd_commercial_accounts set plan_id='profissional' where id=b;
 raise exception 'downgrade admitted with excess seats';exception when check_violation then null;end;
 insert into public.bd_commercial_account_members values(d,owner,'owner',true),(e,owner,'owner',true);
 if public.bd_commercial_reserve_capacity(a,other_user,'project',md5('cross')::uuid)<>'denied' or
 public.bd_commercial_reserve_capacity(b,other_user,'project',md5('viewer')::uuid)<>'denied' or
 public.bd_commercial_reserve_capacity(d,owner,'project',md5('unpaid')::uuid)<>'denied' or
 public.bd_commercial_reserve_capacity(e,owner,'project',md5('stale')::uuid)<>'denied'
 then raise exception 'ineligible capacity caller';end if;
 for i in 1..10 loop
  if public.bd_commercial_reserve_capacity(a,owner,'project',md5('p-'||i)::uuid)<>'reserved' then raise exception 'professional project';end if;
 end loop;
 if public.bd_commercial_reserve_capacity(a,owner,'project',md5('p-1')::uuid)<>'existing' or
 public.bd_commercial_reserve_capacity(a,owner,'project',md5('p-11')::uuid)<>'limit' then raise exception 'professional capacity or idempotency';end if;
 if public.bd_commercial_release_project(a,owner,md5('p-1')::uuid)<>'released' or
 public.bd_commercial_release_project(a,owner,md5('p-1')::uuid)<>'existing' or
 public.bd_commercial_reserve_capacity(a,owner,'project',md5('p-1')::uuid)<>'released' or
 public.bd_commercial_reserve_capacity(a,owner,'project',md5('p-11')::uuid)<>'reserved' then raise exception 'project release';end if;
 for i in 1..50 loop if public.bd_commercial_reserve_capacity(b,owner,'project',md5('b-'||i)::uuid)<>'reserved' then raise exception 'business project';end if;end loop;
 if public.bd_commercial_reserve_capacity(b,owner,'project',md5('b-51')::uuid)<>'limit' then raise exception 'business project cap';end if;
 for i in 1..51 loop if public.bd_commercial_reserve_capacity(c,owner,'project',md5('c-'||i)::uuid)<>'reserved' then raise exception 'unlimited project';end if;end loop;
 for i in 1..20 loop if public.bd_commercial_reserve_capacity(a,owner,'analysis',md5('a-ai-'||i)::uuid)<>'reserved' then raise exception 'professional usage';end if;end loop;
 if public.bd_commercial_reserve_capacity(a,owner,'analysis',md5('a-ai-21')::uuid)<>'limit' then raise exception 'professional analysis cap';end if;
 for i in 1..100 loop if public.bd_commercial_reserve_capacity(b,owner,'analysis',md5('b-ai-'||i)::uuid)<>'reserved' then raise exception 'business usage';end if;end loop;
 if public.bd_commercial_reserve_capacity(b,owner,'analysis',md5('b-ai-101')::uuid)<>'limit' then raise exception 'business analysis cap';end if;
 for i in 1..500 loop if public.bd_commercial_reserve_capacity(c,owner,'analysis',md5('c-ai-'||i)::uuid)<>'reserved' then raise exception 'corporate usage';end if;end loop;
 if public.bd_commercial_reserve_capacity(c,owner,'analysis',md5('c-ai-501')::uuid)<>'limit' then raise exception 'corporate analysis cap';end if;
 if public.bd_commercial_release_project(b,md5('capacity-user-3')::uuid,md5('b-1')::uuid)<>'denied' then raise exception 'member release';end if;
 update public.bd_commercial_account_members set active=false where account_id=b and user_id=other_user;
 insert into public.bd_commercial_account_members values(b,md5('capacity-user-11')::uuid,'member',true);
 update public.bd_commercial_accounts set billing_status='canceled' where id=e;
 if public.bd_commercial_reserve_capacity(e,owner,'analysis',md5('cancel')::uuid)<>'denied' then raise exception 'canceled capacity';end if;
 begin insert into public.bd_commercial_capacity_usage(account_id,kind,request_id) values(a,'project',md5('direct')::uuid);
 raise exception 'direct service ledger insertion allowed';exception when insufficient_privilege then null;end;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub',md5('capacity-user-1')::uuid::text,true);
do $$ declare j jsonb:=public.bd_commercial_my_account_status();begin
 if j->>'operationalAccessGranted'<>'false' or j#>>'{memberships,0,limits,seats}'<>'1' or j#>>'{memberships,0,usage,seats}'<>'1' or j#>>'{memberships,0,usage,projects}'<>'10' or j#>>'{memberships,0,usage,analyses}'<>'20' then raise exception 'own capacity summary: %',j;end if;
 if j#>'{memberships,2,limits,projects}'<>'null'::jsonb or j#>>'{memberships,2,usage,analyses}'<>'500' then raise exception 'corporate summary: %',j;end if;
 begin perform public.bd_commercial_reserve_capacity('20000000-0000-4000-8000-000000000001',md5('capacity-user-1')::uuid,'project',md5('bad')::uuid);
 raise exception 'authenticated reservation allowed';exception when insufficient_privilege then null;end;
 begin perform * from public.bd_commercial_capacity_usage;
 raise exception 'authenticated ledger read allowed';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub',md5('capacity-user-52')::uuid::text,true);
do $$ begin if public.bd_commercial_my_account_status()->>'status'<>'not_enrolled' then raise exception 'foreign usage visible';end if;end $$;
reset role;
rollback;
