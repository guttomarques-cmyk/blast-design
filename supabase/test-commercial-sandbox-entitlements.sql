-- Disposable fixture only, after reconciliation fixture.
\set ON_ERROR_STOP on
\ir commercial-sandbox-entitlements.sql
set role service_role;
do $$
declare a uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; b uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 u uuid:='11111111-1111-4111-8111-111111111111'; v uuid:='22222222-2222-4222-8222-222222222222'; w uuid:='33333333-3333-4333-8333-333333333333';
 day date:=(now() at time zone 'America/Sao_Paulo')::date; j jsonb;
begin
 perform public.bd_sb_enqueue('evt11','payment','pay_renew','PAYMENT_RECEIVED');
 perform public.bd_sb_apply_payment('evt11','pay_renew','sub_a',null,null,19990,19990,'MONTHLY',true,true,day,clock_timestamp());
 perform public.bd_sb_enqueue('evt12','payment','pay_b','PAYMENT_RECEIVED');
 perform public.bd_sb_apply_payment('evt12','pay_b','sub_b',null,null,815898,815898,'YEARLY',true,true,day,clock_timestamp());
 j:=public.bd_sb_account_status(a,u);
 if j is null or j->>'planId'<>'profissional' or j->>'role'<>'owner' or j->>'active'<>'true' or j#>>'{usage,projects}'<>'10' or j#>>'{usage,aiAnalyses}'<>'20' then raise exception 'usage summary';end if;
 if public.bd_sb_account_status(a,v) is not null or public.bd_sb_account_status(b,u) is not null then raise exception 'cross tenant summary';end if;
 if public.bd_sb_account_status(b,w)->>'role'<>'viewer' then raise exception 'viewer account summary';end if;
 if public.bd_sb_archive_project(a,v,md5('project1')::uuid)<>'denied' then raise exception 'foreign archive';end if;
 if public.bd_sb_archive_project(b,w,md5('project1')::uuid)<>'denied' then raise exception 'viewer archive';end if;
 if public.bd_sb_archive_project(a,u,md5('project1')::uuid)<>'archived' then raise exception 'archive';end if;
 if public.bd_sb_archive_project(a,u,md5('project1')::uuid)<>'existing' then raise exception 'archive idempotence';end if;
 if public.bd_sb_allocate(a,u,'project',md5('project11')::uuid)<>'allocated' then raise exception 'archive did not free capacity';end if;
 if public.bd_sb_remove_member(b,w,v)<>'denied' or public.bd_sb_remove_member(b,v,v)<>'denied' then raise exception 'owner removal';end if;
 if public.bd_sb_remove_member(b,v,w)<>'removed' then raise exception 'membership removal';end if;
 -- Match two HTTP/RPC requests: stable read must use the next statement snapshot.
 if public.bd_sb_account_status(b,w) is not null then raise exception 'membership still visible after removal';end if;
 if public.bd_sb_add_member(b,v,w,'manager')<>'allocated' then raise exception 'seat not reusable';end if;
 if public.bd_sb_remove_member(b,w,v)<>'denied' then raise exception 'manager removed owner';end if;
 if public.bd_sb_account_status(a,u)#>>'{usage,projects}'<>'10' then raise exception 'active usage mismatch';end if;
end $$;
reset role;
set role authenticated;
do $$ begin
 begin
  perform public.bd_sb_account_status('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111');
  raise exception 'client called privileged account status';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
select 'shadow entitlements: ownership, quota reuse and membership revocation passed' as result;
