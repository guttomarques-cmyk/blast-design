-- Executed ONLY after test-commercial-sandbox-ledger.sql in disposable Postgres.
\set ON_ERROR_STOP on
\ir commercial-sandbox-lifecycle.sql
update public.bd_commercial_sandbox_checkouts
set state='expired',checkout_id='aaaaaaaa-0000-4000-8000-000000000001',
checkout_link='https://sandbox.asaas.com/checkoutSession/show?id=aaaaaaaa-0000-4000-8000-000000000001',proof=repeat('a',64)
where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
update public.bd_commercial_sandbox_checkouts
set state='expired',checkout_id='bbbbbbbb-0000-4000-8000-000000000002',
checkout_link='https://sandbox.asaas.com/checkoutSession/show?id=bbbbbbbb-0000-4000-8000-000000000002',proof=repeat('b',64)
where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
set role service_role;
do $$
declare a uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; b uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 u uuid:='11111111-1111-4111-8111-111111111111'; v uuid:='22222222-2222-4222-8222-222222222222'; w uuid:='33333333-3333-4333-8333-333333333333';
 day date:=(now() at time zone 'America/Sao_Paulo')::date; stamp timestamptz:=now(); id uuid; i int;
begin
 if public.bd_sb_enqueue('evt01','payment','pay_a','PAYMENT_CREATED')<>'pending' then raise exception 'queue';end if;
 if public.bd_sb_apply_payment('evt01','pay_a','sub_a',a,'aaaaaaaa-0000-4000-8000-000000000001',19990,19990,'MONTHLY',true,false,day,stamp-interval '10 seconds')<>'applied' then raise exception 'bind';end if;
 if public.bd_sb_can_use(a,u) then raise exception 'unpaid access';end if;
 if public.bd_sb_enqueue('evt01','payment','pay_other','PAYMENT_CREATED')<>'conflict' then raise exception 'duplicate conflict';end if;
 if public.bd_sb_enqueue('evt01','payment','pay_a','PAYMENT_CREATED')<>'done' then raise exception 'duplicate idempotency';end if;
 perform public.bd_sb_enqueue('evt02','payment','pay_a','PAYMENT_CONFIRMED');
 perform public.bd_sb_apply_payment('evt02','pay_a','sub_a',null,null,19990,19990,'MONTHLY',true,true,day,stamp-interval '9 seconds');
 if not public.bd_sb_can_use(a,u) or public.bd_sb_can_use(a,v) then raise exception 'paid owner or tenant isolation';end if;
 if public.bd_sb_add_member(a,u,w,'member')<>'limit' then raise exception 'seat cap';end if;
 for i in 1..10 loop
  id:=md5('project'||i)::uuid;
  if public.bd_sb_allocate(a,u,'project',id)<>'allocated' then raise exception 'project allocation';end if;
 end loop;
 if public.bd_sb_allocate(a,u,'project',md5('project1')::uuid)<>'existing' then raise exception 'project idempotency';end if;
 if public.bd_sb_allocate(a,u,'project',md5('project11')::uuid)<>'limit' then raise exception 'project cap';end if;
 if public.bd_sb_allocate(a,v,'project',md5('foreign')::uuid)<>'denied' then raise exception 'foreign allocation';end if;
 for i in 1..20 loop
  if public.bd_sb_allocate(a,u,'ai',md5('analysis'||i)::uuid)<>'allocated' then raise exception 'AI allocation';end if;
 end loop;
 if public.bd_sb_allocate(a,u,'ai',md5('analysis21')::uuid)<>'limit' then raise exception 'AI cap';end if;
 perform public.bd_sb_enqueue('evt03','payment','pay_b','PAYMENT_RECEIVED');
 if public.bd_sb_apply_payment('evt03','pay_b','sub_b',b,'bbbbbbbb-0000-4000-8000-000000000002',815898,815898,'YEARLY',true,true,day,stamp-interval '8 seconds')<>'applied' then raise exception 'second tenant';end if;
 if not public.bd_sb_can_use(b,v) or public.bd_sb_can_use(b,u) then raise exception 'second tenant isolation';end if;
 if public.bd_sb_add_member(b,v,w,'viewer')<>'allocated' then raise exception 'seat allocation';end if;
 if not public.bd_sb_can_use(b,w) or public.bd_sb_allocate(b,w,'project',md5('viewer')::uuid)<>'denied' then raise exception 'viewer role';end if;
 if public.bd_sb_add_member(b,w,u,'manager')<>'denied' then raise exception 'viewer escalation';end if;
 perform public.bd_sb_enqueue('evt04','payment','pay_renew','PAYMENT_CREATED');
 perform public.bd_sb_apply_payment('evt04','pay_renew','sub_a',null,null,19990,19990,'MONTHLY',true,false,day+30,stamp-interval '7 seconds');
 if not public.bd_sb_can_use(a,u) then raise exception 'future unpaid renewal blocked active cycle';end if;
 perform public.bd_sb_enqueue('evt05','payment','pay_a','PAYMENT_REFUNDED');
 perform public.bd_sb_apply_payment('evt05','pay_a','sub_a',null,null,19990,19990,'MONTHLY',true,false,day,stamp-interval '6 seconds');
 if public.bd_sb_can_use(a,u) then raise exception 'refund still grants';end if;
 perform public.bd_sb_enqueue('evt06','payment','pay_a','PAYMENT_CONFIRMED');
 perform public.bd_sb_apply_payment('evt06','pay_a','sub_a',null,null,19990,19990,'MONTHLY',true,true,day,stamp-interval '8 seconds');
 if public.bd_sb_can_use(a,u) then raise exception 'old snapshot resurrected refund';end if;
 perform public.bd_sb_enqueue('evt07','payment','pay_b','PAYMENT_OVERDUE');
 perform public.bd_sb_apply_payment('evt07','pay_b','sub_b',null,null,815898,815898,'YEARLY',true,false,day,stamp-interval '5 seconds');
 if public.bd_sb_can_use(b,v) then raise exception 'overdue still grants';end if;
 perform public.bd_sb_enqueue('evt08','payment','pay_b','PAYMENT_RECEIVED');
 perform public.bd_sb_apply_payment('evt08','pay_b','sub_b',null,null,815898,815898,'YEARLY',true,true,day,stamp-interval '4 seconds');
 if not public.bd_sb_can_use(b,v) then raise exception 'payment recovery';end if;
 perform public.bd_sb_enqueue('evt09','subscription','sub_b','SUBSCRIPTION_DELETED');
 perform public.bd_sb_apply_subscription('evt09','sub_b',false,null,null,stamp-interval '3 seconds');
 if public.bd_sb_can_use(b,v) then raise exception 'canceled grants';end if;
 perform public.bd_sb_enqueue('evt10','payment','pay_unmatched','PAYMENT_CONFIRMED');
 if public.bd_sb_apply_payment('evt10','pay_unmatched','sub_unknown',null,null,19990,19990,'MONTHLY',true,true,day,stamp)<>'unmatched' then raise exception 'unknown granted';end if;
 if (select count(*) from public.bd_sb_tenants)<>2 then raise exception 'unexpected tenant';end if;
end $$;
reset role;
set role authenticated;
do $$ begin
 begin
  perform public.bd_sb_can_use('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111');
  raise exception 'client invoked privileged RPC';
 exception when insufficient_privilege then null;end;
 begin
  perform * from public.bd_sb_tenants;
  raise exception 'client can enumerate tenants';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
set role anon;
do $$ begin
 begin
  perform * from public.bd_sb_events;
  raise exception 'anonymous can enumerate events';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
select 'shadow lifecycle: all synthetic checks passed' as result;
