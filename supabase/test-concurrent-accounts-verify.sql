\set ON_ERROR_STOP on
do $$ begin
 if (select count(*) from public.bd_commercial_accounts)<>50
 or (select count(*) from public.bd_commercial_account_members)<>50
 or (select count(*) from bd_commercial_private.projects)<>50
 or (select count(distinct account_id) from bd_commercial_private.projects)<>50
 or (select count(*) from public.bd_commercial_capacity_usage where kind='project' and not released)<>50
 then raise exception 'fixture totals inconsistent';end if;
end $$;
begin;
set local role authenticated;
do $$ declare i integer; a uuid; b uuid; j jsonb;
begin
 for i in 1..50 loop
  a:=md5('concurrent-account-'||i)::uuid;b:=md5('concurrent-account-'||(i%50+1))::uuid;
  perform set_config('request.jwt.claim.sub',md5('concurrent-user-'||i)::uuid::text,true);
  j:=public.bd_commercial_project_request(a,'list');
  if j->>'status' is distinct from 'ok' or jsonb_array_length(j->'projects')<>1
   or j#>>'{projects,0,title}' is distinct from 'Synthetic project '||i
   or public.bd_commercial_project_request(b,'list')->>'status' is distinct from 'denied'
  then raise exception 'read or isolation after restore %',i;end if;
 end loop;
end $$;
rollback;
select '50 isolated synthetic accounts and project records verified' as result;
