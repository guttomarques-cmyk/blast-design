\set ON_ERROR_STOP on
begin;
set local role authenticated;
select set_config('bd.fixture_index', :'fixture_index', true);
do $$
declare i integer:=current_setting('bd.fixture_index')::integer;
 a uuid:=md5('concurrent-account-'||i)::uuid;
 b uuid:=md5('concurrent-account-'||(i%50+1))::uuid;
 p uuid:=md5('shared-project-id')::uuid; j jsonb;
 title_text text:='Synthetic project '||i;
begin
 if i not between 1 and 50 then raise exception 'invalid fixture index';end if;
 perform set_config('request.jwt.claim.sub',md5('concurrent-user-'||i)::uuid::text,true);
 j:=public.bd_commercial_my_account_status();
 if j->>'status' is distinct from 'account_only' or jsonb_array_length(j->'memberships')<>1
 or j#>>'{memberships,0,accountId}' is distinct from a::text
 then raise exception 'membership isolation %',i;end if;
 if public.bd_commercial_project_request(a,'create',p,title_text)->>'status' is distinct from 'created'
 then raise exception 'write isolation %',i;end if;
 if public.bd_commercial_project_request(a,'create',p,title_text)->>'status' is distinct from 'existing'
 then raise exception 'idempotency %',i;end if;
 j:=public.bd_commercial_project_request(a,'list');
 if j->>'status' is distinct from 'ok' or jsonb_array_length(j->'projects')<>1
 or j#>>'{projects,0,title}' is distinct from title_text
 or j#>>'{projects,0,projectId}' is distinct from p::text
 then raise exception 'own project listing %',i;end if;
 if public.bd_commercial_project_request(b,'list')->>'status' is distinct from 'denied'
 or public.bd_commercial_project_request(b,'rename',p,'not authorized',1)->>'status' is distinct from 'denied'
 then raise exception 'foreign data accessible %',i;end if;
end $$;
commit;
