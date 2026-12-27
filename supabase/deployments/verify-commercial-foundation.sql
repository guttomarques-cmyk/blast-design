-- Read-only post-deployment checks; no fixtures or paid accounts.
begin;

do $$ begin
 if exists(select 1 from public.bd_commercial_accounts) or exists(select 1 from public.bd_commercial_account_members) or exists(select 1 from public.bd_commercial_capacity_usage) or exists(select 1 from bd_commercial_private.projects) then raise exception 'unexpected new account data';end if;
 if has_table_privilege('authenticated','public.bd_commercial_accounts','SELECT') or has_table_privilege('authenticated','public.bd_commercial_account_members','INSERT') or has_table_privilege('authenticated','public.bd_commercial_capacity_usage','INSERT') or has_table_privilege('authenticated','bd_commercial_private.projects','SELECT') or has_function_privilege('anon','public.bd_commercial_my_account_status()','EXECUTE') or has_function_privilege('anon','public.bd_commercial_project_request(uuid,text,uuid,text,integer,uuid,integer)','EXECUTE') or has_function_privilege('authenticated','public.bd_commercial_reserve_capacity(uuid,uuid,text,uuid)','EXECUTE') then raise exception 'commercial grants unsafe';end if;
end $$;

select set_config('bd_trial.admin',(select user_id::text from public.bd_profiles where active and role='admin' limit 1),true);
select set_config('bd_trial.outsider',gen_random_uuid()::text,true);
set local role authenticated;
do $$ declare result jsonb; begin
 perform set_config('request.jwt.claim.sub',current_setting('bd_trial.admin'),true);
 result:=public.bd_commercial_my_account_status();
 if result->>'status'<>'existing_profile' or result->>'operationalAccessGranted'<>'false' then raise exception 'legacy user incorrectly classified';end if;
 perform set_config('request.jwt.claim.sub',current_setting('bd_trial.outsider'),true);
 result:=public.bd_commercial_my_account_status();
 if result->>'status'<>'not_enrolled' or result->>'operationalAccessGranted'<>'false' then raise exception 'unknown user granted permission';end if;
 result:=public.bd_commercial_project_request(gen_random_uuid(),'list');
 if result->>'status'<>'denied' or result->>'operationalAccessGranted'<>'false' then raise exception 'unverified account access';end if;
end $$;
reset role;

rollback;
select (select count(*) from public.bd_croqui_documents) as legacy_documents,
 (select count(*) from public.bd_engineering_library) as legacy_library,
 (select count(*) from public.bd_operational_records) as legacy_records,
 (select count(*) from public.bd_commercial_accounts) as commercial_accounts;
