-- Staged boundary between legacy technical tables and new commercial identities.
-- No row is migrated or assigned to an account. Existing admin and portal roles
-- stay unchanged. Only active legacy admins may access their own private
-- document/library rows via the existing owner policies.
begin;
do $$ begin
 if to_regclass('public.bd_croqui_documents') is null or to_regclass('public.bd_engineering_library') is null
 or to_regprocedure('public.bd_is_admin()') is null then raise exception 'legacy schema missing';end if;
 if exists(select 1 from pg_class c where c.oid in ('public.bd_croqui_documents'::regclass,'public.bd_engineering_library'::regclass) and not c.relrowsecurity) then
  raise exception 'legacy RLS not enabled';
 end if;
end $$;
create policy bd_commercial_legacy_admin_guard on public.bd_croqui_documents
 as restrictive for all to authenticated using ((select public.bd_is_admin())) with check ((select public.bd_is_admin()));
create policy bd_commercial_legacy_admin_guard on public.bd_engineering_library
 as restrictive for all to authenticated using ((select public.bd_is_admin())) with check ((select public.bd_is_admin()));
commit;
