\set ON_ERROR_STOP on
-- This script is for a disposable PostgreSQL service only.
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
\ir commercial-operational-records.sql
\ir commercial-team-portal.sql
\ir commercial-specialized.sql
\ir service-request-module.sql
\ir standalone-service-requests.sql
begin;
insert into auth.users(id) select md5('online-user-'||i)::uuid from generate_series(1,6) i;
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
 j:=public.bd_commercial_service_request(a,'create',r,jsonb_build_object('_id',r,'_projectId',null,'cliente','Cliente fixture'));
 if j->>'status' is distinct from 'created' or j#>>'{record,revision}' is distinct from '1' then raise exception 'standalone before any project %',j;end if;
 if public.bd_commercial_service_request(a,'create',r,jsonb_build_object('_id',r,'_projectId',null,'cliente','Cliente fixture'))->>'status' is distinct from 'existing' then raise exception 'standalone idempotence';end if;
 if public.bd_commercial_service_request(a,'create',s,jsonb_build_object('_id',s,'_projectId',p,'cliente','Cliente fixture'))->>'status' is distinct from 'invalid' then raise exception 'standalone rejects linked payload';end if;
 if jsonb_array_length(public.bd_commercial_service_request(a,'list')->'records')<>1 or public.bd_commercial_service_request(a,'get',r)->>'status' is distinct from 'ok' then raise exception 'standalone list/get';end if;
 if public.bd_commercial_service_request(a,'update',r,jsonb_build_object('_id',r,'cliente','Cliente novo'),8)->>'status' is distinct from 'conflict' then raise exception 'standalone stale update';end if;
 if public.bd_commercial_service_request(a,'update',r,jsonb_build_object('_id',r,'cliente','Cliente novo'),1)->>'status' is distinct from 'updated' then raise exception 'standalone update';end if;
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
 if public.bd_commercial_module_request(a,p,'Pedidos de Serviço','create',gen_random_uuid(),'{"recursos":{"epi":2}}')->>'status' is distinct from 'created' then raise exception 'service request write';end if;
 if jsonb_array_length(public.bd_commercial_module_request(a,p,'Pedidos de Serviço','list')->'records')<>1 or jsonb_array_length(public.bd_commercial_module_request(a,q,'Pedidos de Serviço','list')->'records')<>0 then raise exception 'service request scope';end if;

 if public.bd_commercial_module_request(a,p,'Bancadas','create',r,jsonb_build_object('x',repeat('a',2100000)))->>'status' is distinct from 'invalid' then raise exception 'unbounded body';end if;
 perform set_config('request.jwt.claim.sub',md5('online-user-2')::uuid::text,true);
 j:=public.bd_commercial_service_request(a,'list');
 if j->>'canWrite' is distinct from 'false' or j->>'canArchive' is distinct from 'false' or jsonb_array_length(j->'records')<>1 or public.bd_commercial_service_request(a,'update',r,jsonb_build_object('_id',r,'cliente','viewer'),2)->>'status' is distinct from 'denied' then raise exception 'standalone viewer %',j;end if;
 j:=public.bd_commercial_module_request(a,p,'Sismografia','list');
 if j->>'canWrite' is distinct from 'false' or jsonb_array_length(j->'records')<>2 or public.bd_commercial_module_request(a,p,'Sismografia','update',r,'{"bad":1}',2)->>'status' is distinct from 'denied' then raise exception 'viewer %',j;end if;
 perform set_config('request.jwt.claim.sub',md5('online-user-3')::uuid::text,true);
 if public.bd_commercial_service_request(a,'update',r,jsonb_build_object('_id',r,'cliente','member'),2)->>'status' is distinct from 'updated' or public.bd_commercial_service_request(a,'archive',r,null,3)->>'status' is distinct from 'denied' then raise exception 'standalone member permissions';end if;
 if public.bd_commercial_module_request(a,p,'Sismografia','update',r,'{"member":1}',2)->>'status' is distinct from 'updated' or public.bd_commercial_module_request(a,p,'Sismografia','archive',r,null,3)->>'status' is distinct from 'denied' then raise exception 'member permissions';end if;
 perform set_config('request.jwt.claim.sub',md5('online-user-4')::uuid::text,true);
 if public.bd_commercial_service_request(a,'archive',r,null,3)->>'status' is distinct from 'archived' or public.bd_commercial_service_request(a,'get',r)->>'status' is distinct from 'denied' then raise exception 'standalone manager archive';end if;
 if public.bd_commercial_module_request(a,p,'Sismografia','archive',r,null,3)->>'status' is distinct from 'archived' then raise exception 'manager archive';end if;
 perform set_config('request.jwt.claim.sub',md5('online-user-5')::uuid::text,true);
 if public.bd_commercial_service_request(a,'list')->>'status' is distinct from 'denied' or jsonb_array_length(public.bd_commercial_service_request(b,'list')->'records')<>0 then raise exception 'standalone cross account';end if;
 if public.bd_commercial_project_request(b,'create',p,'Project B')->>'status' is distinct from 'created' then raise exception 'project B fixture';end if;
 if public.bd_commercial_module_request(a,p,'Sismografia','list')->>'status' is distinct from 'denied' or public.bd_commercial_module_request(a,p,'Sismografia','update',s,'{"cross":1}',1)->>'status' is distinct from 'denied' then raise exception 'cross account';end if;
 if jsonb_array_length(public.bd_commercial_module_request(b,p,'Sismografia','list')->'records')<>0 then raise exception 'cross tenant UUID';end if;
 perform set_config('request.jwt.claim.sub',md5('online-user-6')::uuid::text,true);
 if public.bd_commercial_module_request(a,p,'Sismografia','list')->>'status' is distinct from 'denied' then raise exception 'legacy bypass';end if;
 if public.bd_commercial_service_request(a,'list')->>'status' is distinct from 'denied' then raise exception 'standalone legacy bypass';end if;
 begin perform * from bd_commercial_private.service_requests;raise exception 'direct standalone table exposed';exception when insufficient_privilege then null;end;
 begin perform * from bd_commercial_private.module_records;raise exception 'direct table exposed';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role service_role;
update public.bd_commercial_accounts set billing_status='past_due' where id=md5('online-a')::uuid;
reset role;
set local role authenticated;
do $$ begin
 perform set_config('request.jwt.claim.sub',md5('online-user-1')::uuid::text,true);
 if public.bd_commercial_service_request(md5('online-a')::uuid,'list')->>'status' is distinct from 'denied' then raise exception 'standalone lapse data exposure';end if;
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
 begin perform public.bd_commercial_service_request(md5('online-a')::uuid,'list');raise exception 'anonymous standalone execution';exception when insufficient_privilege then null;end;
 begin perform public.bd_commercial_module_request(md5('online-a')::uuid,md5('online-project')::uuid,'Sismografia','list');raise exception 'anonymous execution';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
select 'commercial operational records: all authorization, tenancy, archive, payment and pagination checks passed' as result;
-- Independent fixtures for invitations and published documents.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 (md5('team-owner')::uuid,'owner@example.test',now()),
 (md5('team-customer')::uuid,'customer@example.test',now()),
 (md5('team-other')::uuid,'other@example.test',now()),
 (md5('team-unverified')::uuid,'unverified@example.test',null),
 (md5('team-member')::uuid,'member@example.test',now());
set local role service_role;
insert into public.bd_commercial_accounts(id,plan_id,active,billing_status,provider_environment,verified_at,coverage_until) values
 (md5('team-a')::uuid,'empresarial',true,'paid','production',now(),now()+interval '1 month'),
 (md5('team-b')::uuid,'profissional',true,'paid','production',now(),now()+interval '1 month');
insert into public.bd_commercial_account_members(account_id,user_id,role,active) values
 (md5('team-a')::uuid,md5('team-owner')::uuid,'owner',true),
 (md5('team-b')::uuid,md5('team-other')::uuid,'owner',true);
reset role;
set local role authenticated;
do $$
declare a uuid:=md5('team-a')::uuid;b uuid:=md5('team-b')::uuid;p uuid:=md5('team-p')::uuid;q uuid:=md5('team-q')::uuid;d uuid:=md5('team-doc')::uuid;
 code text;badcode text;teamcode text;j jsonb; customer uuid:=md5('team-customer')::uuid;
begin
 perform set_config('request.jwt.claim.sub',md5('team-owner')::uuid::text,true);
 if public.bd_commercial_project_request(a,'create',p,'Shared project')->>'status'<>'created' or public.bd_commercial_project_request(a,'create',q,'Private project')->>'status'<>'created' then raise exception 'project setup';end if;
 j:=public.bd_commercial_team_request('invite',a,'customer@example.test','portal',p);
 if j->>'status' is distinct from 'invited' then raise exception 'invite failed %',j;end if;code:=j->>'code';
 badcode:=public.bd_commercial_team_request('invite',a,'unverified@example.test','portal',p)->>'code';
 teamcode:=public.bd_commercial_team_request('invite',a,'member@example.test','member')->>'code';
 if public.bd_commercial_portal_request(a,'publish',p,d,'Report','Shared summary','JVBERi0xLjQ=')->>'status' is distinct from 'published' then raise exception 'publish';end if;
 if public.bd_commercial_portal_request(a,'publish',q,d,'Private report','PRIVATE',null)->>'status' is distinct from 'published' then raise exception 'publish private';end if;
 if public.bd_commercial_module_request(a,p,'Sismografia','create',gen_random_uuid(),'{"internal":"SECRET"}')->>'status' is distinct from 'created' then raise exception 'internal record';end if;
 if public.bd_commercial_module_request(a,p,'Engenharia Inteligente','create',gen_random_uuid(),'{"test":"analysis"}')->>'status' is distinct from 'created' then raise exception 'specialized write';end if;
 if public.bd_commercial_module_request(a,p,'Engenharia de Fragmentação','create',gen_random_uuid(),'{"test":"photo"}')->>'status' is distinct from 'created' then raise exception 'fragmentation write';end if;
 if public.bd_commercial_module_request(a,p,'Rascunho de Engenharia','create',gen_random_uuid(),'{"test":"draft"}')->>'status' is distinct from 'created' then raise exception 'draft write';end if;
 if public.bd_commercial_analysis_request(a,p,false)->>'status' is distinct from 'ok' then raise exception 'analysis permission';end if;
 if public.bd_commercial_analysis_request(a,p,true)->>'status' is distinct from 'reserved' then raise exception 'analysis reservation';end if;
 if public.bd_commercial_analysis_request(a,gen_random_uuid(),true)->>'status' is distinct from 'denied' then raise exception 'analysis project isolation';end if;

 perform set_config('request.jwt.claim.sub',md5('team-other')::uuid::text,true);
 if public.bd_commercial_team_request('redeem',p_code=>code)->>'status' is distinct from 'denied' then raise exception 'email boundary';end if;
 if public.bd_commercial_team_request('invite',b,'customer@example.test','member')->>'status' is distinct from 'denied' then raise exception 'professional quota';end if;
 perform set_config('request.jwt.claim.sub',md5('team-unverified')::uuid::text,true);
 if public.bd_commercial_team_request('redeem',p_code=>badcode)->>'status' is distinct from 'denied' then raise exception 'unverified email';end if;
 perform set_config('request.jwt.claim.sub',customer::text,true);
 if public.bd_commercial_team_request('redeem',p_code=>code)->>'status' is distinct from 'redeemed' then raise exception 'redemption';end if;
 if public.bd_commercial_team_request('redeem',p_code=>code)->>'status' is distinct from 'denied' then raise exception 'reused invitation';end if;
 j:=public.bd_commercial_my_account_status();
 if j#>>'{memberships,0,role}' is distinct from 'portal' or j#>>'{memberships,0,usage}' is not null then raise exception 'portal classification %',j;end if;
 if public.bd_commercial_service_request(a,'list')->>'status' is distinct from 'denied' then raise exception 'portal leaked standalone requests';end if;
 if public.bd_commercial_project_request(a,'list')->>'status' is distinct from 'denied' then raise exception 'portal leaked project list';end if;
 if public.bd_commercial_module_request(a,p,'Sismografia','list')->>'status' is distinct from 'denied' then raise exception 'portal leaked technical records';end if;
 if public.bd_commercial_analysis_request(a,p,true)->>'status' is distinct from 'denied' then raise exception 'portal analysis quota';end if;
 j:=public.bd_commercial_portal_request(a,'projects');
 if jsonb_array_length(j->'projects')<>1 or j#>>'{projects,0,id}'<>p::text then raise exception 'portal project scope %',j;end if;
 if public.bd_commercial_portal_request(a,'list',q)->>'status' is distinct from 'denied' then raise exception 'portal private project';end if;
 if public.bd_commercial_portal_request(a,'download',q,d)->>'status' is distinct from 'denied' then raise exception 'portal cross-project PDF';end if;
 if public.bd_commercial_portal_request(a,'download',p,d)->>'pdf' is distinct from 'JVBERi0xLjQ=' then raise exception 'portal PDF';end if;
 if public.bd_commercial_portal_request(a,'publish',p,gen_random_uuid(),'bad','no',null)->>'status' is distinct from 'denied' then raise exception 'portal write';end if;
 if public.bd_commercial_team_request('list',a)->>'status' is distinct from 'denied' then raise exception 'portal team info';end if;
 perform set_config('request.jwt.claim.sub',md5('team-member')::uuid::text,true);
 if public.bd_commercial_team_request('redeem',p_code=>teamcode)->>'status' is distinct from 'redeemed' then raise exception 'team redemption';end if;
 if public.bd_commercial_project_request(a,'list')->>'status' is distinct from 'ok' then raise exception 'team project access';end if;
 if jsonb_array_length(public.bd_commercial_module_request(a,p,'Rascunho de Engenharia','list')->'records')<>0 then raise exception 'other member draft leaked';end if;
 if public.bd_commercial_portal_request(a,'list',p)->>'status' is distinct from 'denied' then raise exception 'member portal admin';end if;
 perform set_config('request.jwt.claim.sub',md5('team-owner')::uuid::text,true);
 if public.bd_commercial_portal_request(a,'revoke',p,d)->>'status' is distinct from 'revoked' then raise exception 'document revocation';end if;
 perform set_config('request.jwt.claim.sub',customer::text,true);
 if public.bd_commercial_portal_request(a,'download',p,d)->>'status' is distinct from 'denied' then raise exception 'revoked document still accessible';end if;
 perform set_config('request.jwt.claim.sub',md5('team-owner')::uuid::text,true);
 if public.bd_commercial_team_request('deactivate',a,p_subject=>customer)->>'status' is distinct from 'revoked' then raise exception 'member revocation';end if;
 perform set_config('request.jwt.claim.sub',customer::text,true);
 if public.bd_commercial_portal_request(a,'projects')->>'status' is distinct from 'denied' then raise exception 'revoked access';end if;
 if has_table_privilege('authenticated','bd_commercial_private.portal_documents','SELECT') or has_table_privilege('authenticated','bd_commercial_private.team_invites','SELECT') or has_function_privilege('anon','public.bd_commercial_team_request(text,uuid,text,text,uuid,uuid,text)','EXECUTE') then raise exception 'direct privilege';end if;
end $$;
reset role;
rollback;
select 'team invite and portal isolation passed' as result;
