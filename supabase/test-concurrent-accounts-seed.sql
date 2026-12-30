\set ON_ERROR_STOP on
-- Only the disposable GitHub Actions PostgreSQL service, after the existing isolation fixture.
do $$ begin
 if current_database()<>'postgres' or not exists(select 1 from pg_namespace where nspname='bd_commercial_private')
 or exists(select 1 from auth.users) or exists(select 1 from public.bd_commercial_accounts)
 then raise exception 'Not an empty disposable fixture';end if;
end $$;
begin;
insert into auth.users(id,email,email_confirmed_at)
select md5('concurrent-user-'||i)::uuid,'test-'||i||'@example.invalid',now() from generate_series(1,50) i;
set local role service_role;
insert into public.bd_commercial_accounts(id,plan_id,active,billing_status,provider_environment,verified_at,coverage_until)
select md5('concurrent-account-'||i)::uuid,'empresarial',true,'paid','production',now(),now()+interval '1 month' from generate_series(1,50) i;
insert into public.bd_commercial_account_members(account_id,user_id,role,active)
select md5('concurrent-account-'||i)::uuid,md5('concurrent-user-'||i)::uuid,'owner',true from generate_series(1,50) i;
commit;
