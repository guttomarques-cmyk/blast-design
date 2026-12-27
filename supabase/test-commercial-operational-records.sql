\set ON_ERROR_STOP on
-- This script is for a disposable PostgreSQL service only.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to anon,authenticated,service_role;
grant execute on function auth.uid() to anon,authenticated,service_role;
create table public.bd_profiles(user_id uuid primary key references auth.users,active boolean,role text);
\ir deployments/20261227223140_commercial_account_project_foundation_dormant.sql
\ir commercial-operational-records.sql
begin;
insert into auth.users select md5('online-user-'||i)::uuid from generate_series(1,6) i;
insert into public.bd_profiles values(md5('online-user-6')::uuid,true,'admin');
set local role service_role;
insert into public.bd_commercial_accounts(id,plan_id,active,billing_status,provider_environment,verified_at,coverage_until) values
 (md5('online-a')::uuid,'empresarial',true,'paid','production',now(),now()+interval '1 month'),
 (md5('online-b')::uuid,'empresarial',true,'paid','production',now(),now()+interval '1 month');
insert into public.bd_commercial_account_members(account_id,user_id,role,active) values
 (md5('online-a')::uuid,md5('online-user-1')::uuid,'owner',true),
 (md5('online-a')::uuid,md5('online-user-2')::uuid,'viewer',true),
 (md5('online-a')::uuid,md5('online-user-3')::uuid,'member',true),
 (md5('online-a')::uuid,md5('online-user-4')::uuid,'manager',true),
 (md5('online-a')::uuid,md5('online-user-6')::uuid,'member',true),
 (md5('online-b')::uuid,md5('online-user-5')::uuid,'owner',true);
reset role;
set local role authenticated;
do $$
declare a uuid:=md5('online-a')::uuid;b uuid:=md5('online-b')::uuid;p uuid:=md5('online-project')::uuid;q uuid:=md5('online-other-project')::uuid;r uuid:=md5('online-record')::uuid;s uuid:=md5('online-record-2')::uuid;j jsonb;
begin
 perform set_config('request.jwt.claim.sub',md5('online-user-1')::uuid::text,true);
 if public.bd_commercial_project_request(a,'create',p,'Project A')->>'status' is distinct from 'created' then raise exception 'project A fixture';end if;
 if public.bd_commercial_project_request(a,'create',q,'Project A2')->>'status' is distinct from 'created' then raise exception 'project A2 fixture';end if;
 j:=public.bd_commercial_module_request(a,p,'Sismografia','create',r,'{"observacoes":"fixture","fotos":[{"nome":"test.jpg","data":"data:image/jpeg;base64,AA=="}]}');
 if j->>'status' is distinct from 'created' or j#>>'{record,revision}' is distinct from '1' then raise exception 'record create %',j;end if;
 if public.bd_commercial_module_request(a,p,'Sismografia','create',r,'{"observacoes":"fixture","fotos":[{"nome":"test.jpg","data":"data:image/jpeg;base64,AA=="}]}')->>'status' is distinct from 'existing' then raise exception 'idempotent retry';end if;
 if public.bd_commercial_module_request(a,p,'Sismografia','create',r,'{"other":1}')->>'status' is distinct from 'conflict' then raise exception 'duplicate overwritten';end if;
 if public.bd_commercial_module_request(a,p,'Sismografia','update',r,'{"new":1}',9)->>'status' is distinct from 'conflict' then raise exception 'stale update';end if;
 if public.bd_commercial_module_request(a,p,'Sismografia','update',r,'{"new":1}',1)->>'status' is distinct from 'updated' then raise exception 'valid update denied';end if;
 if public.bd_commercial_module_request(a,p,'Sismografia','create',s,'{"second":2}')->>'status' is distinct from 'created' then raise exception 'second record';end if;
 j:=public.bd_commercial_module_request(a,p,'Sismografia','list',null,null,null,null,1);
 if jsonb_array_length(j->'records')<>1 or j->>'nextCursor' is null then raise exception 'page %',j;end if;
 j:=public.bd_commercial_module_request(a,p,'Sismografia','list',null,null,null,(j->>'nextCursor')::uuid,1);
 if jsonb_array_length(j->'records')<>1 or j->>'nextCursor' is not null then raise exception 'last page %',j;end if;
 if jsonb_array_length(public.bd_commercial_module_request(a,q,'Sismografia','list')->'records')<>0 or jsonb_array_length(public.bd_commercial_module_request(a,p,'Bancadas','list')->'records')<>0 then raise exception 'project/module isolation';end if;
 if public.bd_commercial_module_request(a,p,'Equipe','list')->>'status' is distinct from 'invalid' then raise exception 'unsupported module exposed';end if;
 if public.bd_commercial_module_request(a,p,'Bancadas','create',r,jsonb_build_object('x',repeat('a',2100000)))->>'status' is distinct from 'invalid' then raise exception 'unbounded body';end if;
 perform set_config('request.jwt.claim.sub',md5('online-user-2')::uuid::text,true);
 j:=public.bd_commercial_module_request(a,p,'Sismografia','list');
 if j->>'canWrite' is distinct from 'false' or jsonb_array_length(j->'records')<>2 or public.bd_commercial_module_request(a,p,'Sismografia','update',r,'{"bad":1}',2)->>'status' is distinct from 'denied' then raise exception 'viewer %',j;end if;
 perform set_config('request.jwt.claim.sub',md5('online-user-3')::uuid::text,true);
 if public.bd_commercial_module_request(a,p,'Sismografia','update',r,'{"member":1}',2)->>'status' is distinct from 'updated' or public.bd_commercial_module_request(a,p,'Sismografia','archive',r,null,3)->>'status' is distinct from 'denied' then raise exception 'member permissions';end if;
 perform set_config('request.jwt.claim.sub',md5('online-user-4')::uuid::text,true);
 if public.bd_commercial_module_request(a,p,'Sismografia','archive',r,null,3)->>'status' is distinct from 'archived' then raise exception 'manager archive';end if;
 perform set_config('request.jwt.claim.sub',md5('online-user-5')::uuid::text,true);
 if public.bd_commercial_project_request(b,'create',p,'Project B')->>'status' is distinct from 'created' then raise exception 'project B fixture';end if;
 if public.bd_commercial_module_request(a,p,'Sismografia','list')->>'status' is distinct from 'denied' or public.bd_commercial_module_request(a,p,'Sismografia','update',s,'{"cross":1}',1)->>'status' is distinct from 'denied' then raise exception 'cross account';end if;
 if jsonb_array_length(public.bd_commercial_module_request(b,p,'Sismografia','list')->'records')<>0 then raise exception 'cross tenant UUID';end if;
 perform set_config('request.jwt.claim.sub',md5('online-user-6')::uuid::text,true);
 if public.bd_commercial_module_request(a,p,'Sismografia','list')->>'status' is distinct from 'denied' then raise exception 'legacy bypass';end if;
 begin perform * from bd_commercial_private.module_records;raise exception 'direct table exposed';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role service_role;
update public.bd_commercial_accounts set billing_status='past_due' where id=md5('online-a')::uuid;
reset role;
set local role authenticated;
do $$ begin
 perform set_config('request.jwt.claim.sub',md5('online-user-1')::uuid::text,true);
 if public.bd_commercial_module_request(md5('online-a')::uuid,md5('online-project')::uuid,'Sismografia','list')->>'status' is distinct from 'denied' then raise exception 'lapse data exposure';end if;
end $$;
reset role;
set local role service_role;
update public.bd_commercial_accounts set billing_status='paid' where id=md5('online-a')::uuid;
update public.bd_commercial_account_members set active=false where account_id=md5('online-a')::uuid and user_id=md5('online-user-2')::uuid;
reset role;
set local role authenticated;
do $$ declare a uuid:=md5('online-a')::uuid;p uuid:=md5('online-project')::uuid;j jsonb;begin
 perform set_config('request.jwt.claim.sub',md5('online-user-2')::uuid::text,true);
 if public.bd_commercial_module_request(a,p,'Sismografia','list')->>'status' is distinct from 'denied' then raise exception 'revoked member access';end if;
 perform set_config('request.jwt.claim.sub',md5('online-user-1')::uuid::text,true);
 if public.bd_commercial_project_request(a,'archive',p,null,1)->>'status' is distinct from 'archived' then raise exception 'project archive';end if;
 j:=public.bd_commercial_module_request(a,p,'Sismografia','list');
 if j->>'status' is distinct from 'ok' or j->>'canWrite' is distinct from 'false' or jsonb_array_length(j->'records')<>1 then raise exception 'archived project read %',j;end if;
 if public.bd_commercial_module_request(a,p,'Sismografia','create',gen_random_uuid(),'{}')->>'status' is distinct from 'denied' then raise exception 'archived project write';end if;
end $$;
reset role;
set local role anon;
do $$ begin
 begin perform public.bd_commercial_module_request(md5('online-a')::uuid,md5('online-project')::uuid,'Sismografia','list');raise exception 'anonymous execution';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
select 'commercial operational records: all authorization, tenancy, archive, payment and pagination checks passed' as result;
