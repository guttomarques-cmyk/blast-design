-- Disposable PostgreSQL fixture; no production connection or real payment.
\set ON_ERROR_STOP on
\ir commercial-project-workspace.sql
begin;
insert into auth.users(id) select md5('workspace-user-'||i)::uuid from generate_series(1,7) i;
set local role service_role;
insert into public.bd_commercial_accounts(id,plan_id,active,billing_status,provider_environment,verified_at,coverage_until) values
 ('30000000-0000-4000-8000-000000000001','profissional',true,'paid','production',now(),now()+interval '1 month'),
 ('30000000-0000-4000-8000-000000000002','empresarial',true,'paid','production',now(),now()+interval '1 month'),
 ('30000000-0000-4000-8000-000000000003','profissional',true,'pending',null,null,null),
 ('30000000-0000-4000-8000-000000000004','profissional',true,'paid','production',now()-interval '49 hours',now()+interval '1 month'),
 ('30000000-0000-4000-8000-000000000005','empresarial',true,'paid','production',now(),now()+interval '1 month');
insert into public.bd_commercial_account_members(account_id,user_id,role,active) values
 ('30000000-0000-4000-8000-000000000001', md5('workspace-user-1')::uuid,'owner',true),
 ('30000000-0000-4000-8000-000000000002', md5('workspace-user-2')::uuid,'owner',true),
 ('30000000-0000-4000-8000-000000000002', md5('workspace-user-3')::uuid,'manager',true),
 ('30000000-0000-4000-8000-000000000002', md5('workspace-user-4')::uuid,'member',true),
 ('30000000-0000-4000-8000-000000000002', md5('workspace-user-5')::uuid,'viewer',true),
 ('30000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111','member',true),
 ('30000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222','member',true),
 ('30000000-0000-4000-8000-000000000003', md5('workspace-user-6')::uuid,'owner',true),
 ('30000000-0000-4000-8000-000000000004', md5('workspace-user-7')::uuid,'owner',true),
 ('30000000-0000-4000-8000-000000000005', md5('workspace-user-7')::uuid,'owner',true);
reset role;
set local role authenticated;
do $$
declare a uuid:='30000000-0000-4000-8000-000000000001'; b uuid:='30000000-0000-4000-8000-000000000002';
 c uuid:='30000000-0000-4000-8000-000000000003'; d uuid:='30000000-0000-4000-8000-000000000004';
 p uuid:=md5('workspace-project-1')::uuid; q uuid:=md5('workspace-project-11')::uuid;
 j jsonb; cursor_id uuid; count_pages int:=0; iterations int:=0;
begin
 perform set_config('request.jwt.claim.sub',md5('workspace-user-1')::uuid::text,true);
 j:=public.bd_commercial_project_request(a,'list');
 if j->>'status' is distinct from 'ok' or j->>'canWrite' is distinct from 'true' or j->>'operationalAccessGranted' is distinct from 'false' or jsonb_array_length(j->'projects')<>0 then raise exception 'empty own list %',j;end if;
 if public.bd_commercial_project_request(b,'list')->>'status' is distinct from 'denied' or
    public.bd_commercial_project_request(b,'create',p,'Invasão')->>'status' is distinct from 'denied' then raise exception 'cross-account access';end if;
 for i in 1..10 loop
  j:=public.bd_commercial_project_request(a,'create',md5('workspace-project-'||i)::uuid,'Projeto '||i);
  if j->>'status' is distinct from 'created' or j->>'operationalAccessGranted' is distinct from 'false' then raise exception 'create %',j;end if;
 end loop;
 if public.bd_commercial_project_request(a,'create',p,'Projeto 1')->>'status' is distinct from 'existing' or
 public.bd_commercial_project_request(a,'create',p,'different')->>'status' is distinct from 'conflict' or
 public.bd_commercial_project_request(a,'create',q,'Projeto 11')->>'status' is distinct from 'limit' then raise exception 'atomic quota/idempotency';end if;
 j:=public.bd_commercial_project_request(a,'rename',p,'Renamed',1);
 if j->>'status' is distinct from 'renamed' or j#>>'{project,revision}' is distinct from '2' then raise exception 'rename %',j;end if;
 if public.bd_commercial_project_request(a,'rename',p,'Stale',1)->>'status' is distinct from 'conflict' then raise exception 'stale write';end if;
 if public.bd_commercial_project_request(a,'archive',p,null,2)->>'status' is distinct from 'archived' or
    public.bd_commercial_project_request(a,'archive',p,null,2)->>'status' is distinct from 'existing' or
    public.bd_commercial_project_request(a,'create',q,'Projeto 11')->>'status' is distinct from 'created'
 then raise exception 'archive and reuse quota';end if;
 loop
  j:=public.bd_commercial_project_request(a,'list',null,null,null,cursor_id,3);
  if j->>'status' is distinct from 'ok' then raise exception 'page %',j;end if;
  count_pages:=count_pages+jsonb_array_length(j->'projects');
  cursor_id:=(j->>'nextCursor')::uuid;iterations:=iterations+1;
  if cursor_id is null then exit;end if;
  if iterations>10 then raise exception 'pagination cycle';end if;
 end loop;
 if count_pages<>11 or iterations<>4 then raise exception 'pagination lost/duplicated entries % %',count_pages,iterations;end if;
 if public.bd_commercial_project_request(a,'list',null,null,null,null,101)->>'status' is distinct from 'invalid' then raise exception 'unbounded page';end if;

 perform set_config('request.jwt.claim.sub',md5('workspace-user-2')::uuid::text,true);
 if public.bd_commercial_project_request(a,'rename',p,'cross',3)->>'status' is distinct from 'denied' then raise exception 'cross project';end if;
 if public.bd_commercial_project_request(b,'create',p,'Own other account')->>'status' is distinct from 'created' then raise exception 'account-local project IDs';end if;
 perform set_config('request.jwt.claim.sub',md5('workspace-user-4')::uuid::text,true);
 if public.bd_commercial_project_request(b,'rename',p,'Member title',1)->>'status' is distinct from 'renamed' or
    public.bd_commercial_project_request(b,'archive',p,null,2)->>'status' is distinct from 'denied' then raise exception 'member permissions';end if;
 perform set_config('request.jwt.claim.sub',md5('workspace-user-5')::uuid::text,true);
 j:=public.bd_commercial_project_request(b,'list');
 if j#>>'{projects,0,title}' is distinct from 'Member title' or j->>'canWrite' is distinct from 'false' or
    public.bd_commercial_project_request(b,'create',q,'bad')->>'status' is distinct from 'denied' then raise exception 'viewer permissions %',j;end if;
 perform set_config('request.jwt.claim.sub',md5('workspace-user-3')::uuid::text,true);
 if public.bd_commercial_project_request(b,'archive',p,null,2)->>'status' is distinct from 'archived' then raise exception 'manager archive';end if;

 perform set_config('request.jwt.claim.sub',md5('workspace-user-6')::uuid::text,true);
 if public.bd_commercial_project_request(c,'create',q,'Unpaid')->>'status' is distinct from 'denied' then raise exception 'unpaid write';end if;
 perform set_config('request.jwt.claim.sub',md5('workspace-user-7')::uuid::text,true);
 if public.bd_commercial_project_request(d,'create',q,'Stale evidence')->>'status' is distinct from 'denied' then raise exception 'stale write';end if;
 for i in 1..11 loop
  if public.bd_commercial_project_request('30000000-0000-4000-8000-000000000005','create',md5('downgrade-'||i)::uuid,'Projeto '||i)->>'status' is distinct from 'created' then raise exception 'downgrade fixture creation';end if;
 end loop;
 perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
 if public.bd_commercial_project_request(b,'list')->>'status' is distinct from 'denied' then raise exception 'legacy admin fallback';end if;
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 if public.bd_commercial_project_request(b,'list')->>'status' is distinct from 'denied' then raise exception 'disabled legacy profile fallback';end if;
 begin
  perform * from bd_commercial_private.projects;
  raise exception 'direct commercial rows exposed';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role service_role;
do $$ begin
 begin
  update public.bd_commercial_accounts set plan_id='profissional' where id='30000000-0000-4000-8000-000000000005';
  raise exception 'downgrade allowed excess active projects';
 exception when check_violation then null;end;
end $$;
update public.bd_commercial_accounts set billing_status='past_due' where id='30000000-0000-4000-8000-000000000001';
update public.bd_commercial_account_members set active=false where account_id='30000000-0000-4000-8000-000000000002' and user_id=md5('workspace-user-5')::uuid;
reset role;
set local role authenticated;
do $$ declare a uuid:='30000000-0000-4000-8000-000000000001'; b uuid:='30000000-0000-4000-8000-000000000002'; j jsonb;
begin
 perform set_config('request.jwt.claim.sub',md5('workspace-user-1')::uuid::text,true);
 j:=public.bd_commercial_project_request(a,'list');
 if j->>'status' is distinct from 'ok' or j->>'canWrite' is distinct from 'false' or jsonb_array_length(j->'projects')<>11 or
  public.bd_commercial_project_request(a,'rename',md5('workspace-project-11')::uuid,'late',1)->>'status' is distinct from 'denied' then raise exception 'read-only after lapse %',j;end if;
 perform set_config('request.jwt.claim.sub',md5('workspace-user-5')::uuid::text,true);
 if public.bd_commercial_project_request(b,'list')->>'status' is distinct from 'denied' then raise exception 'revoked member retained visibility';end if;
end $$;
reset role;
set local role anon;
do $$ begin
 begin perform public.bd_commercial_project_request('30000000-0000-4000-8000-000000000001','list');
 raise exception 'anonymous caller admitted';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$ begin
 if (select count(*) from bd_commercial_private.projects where account_id='30000000-0000-4000-8000-000000000001' and not archived)<>10 or
    (select count(*) from public.bd_commercial_capacity_usage where account_id='30000000-0000-4000-8000-000000000001' and kind='project' and not released)<>10 then raise exception 'registry and quota diverged';end if;
 if (select count(*) from bd_commercial_private.projects where account_id='30000000-0000-4000-8000-000000000002')<>1 then raise exception 'cross-account row count';end if;
end $$;
rollback;
select 'commercial projects: tenant isolation, role checks, atomic quota, pagination, lapse and archive passed' as result;
