-- Security hardening: keep RPC-only tables closed to direct client access.
-- Existing grants, data, privileged RPC implementation and owner access are preserved.
DO $guard$
DECLARE t regclass;
BEGIN
  FOREACH t IN ARRAY ARRAY['bd_commercial_private.module_records'::regclass,'bd_commercial_private.portal_documents'::regclass,'bd_commercial_private.portal_grants'::regclass,'bd_commercial_private.projects'::regclass,'bd_commercial_private.team_invites'::regclass,'public.bd_commercial_account_members'::regclass,'public.bd_commercial_accounts'::regclass,'public.bd_commercial_capacity_usage'::regclass,'public.bd_demo_invites'::regclass] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid=t AND relrowsecurity AND NOT relforcerowsecurity)
      OR has_table_privilege('anon',t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      OR has_table_privilege('authenticated',t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      OR EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=t)
    THEN RAISE EXCEPTION 'Unexpected ACL/RLS state for %; abort',t; END IF;
  END LOOP;
END $guard$;
REVOKE EXECUTE ON FUNCTION public.usuario_pertence_empresa(uuid) FROM PUBLIC, anon;
CREATE POLICY bd_rpc_only_deny_direct_client ON bd_commercial_private.module_records AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY bd_rpc_only_deny_direct_client ON bd_commercial_private.portal_documents AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY bd_rpc_only_deny_direct_client ON bd_commercial_private.portal_grants AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY bd_rpc_only_deny_direct_client ON bd_commercial_private.projects AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY bd_rpc_only_deny_direct_client ON bd_commercial_private.team_invites AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY bd_rpc_only_deny_direct_client ON public.bd_commercial_account_members AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY bd_rpc_only_deny_direct_client ON public.bd_commercial_accounts AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY bd_rpc_only_deny_direct_client ON public.bd_commercial_capacity_usage AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY bd_rpc_only_deny_direct_client ON public.bd_demo_invites AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
DO $verify$
BEGIN
  IF has_function_privilege('anon','public.usuario_pertence_empresa(uuid)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.usuario_pertence_empresa(uuid)','EXECUTE')
    OR NOT has_function_privilege('anon','public.bd_check_demo_invite(text)','EXECUTE')
    OR NOT has_function_privilege('anon','public.bd_redeem_demo_invite(text)','EXECUTE')
  THEN RAISE EXCEPTION 'Unexpected function permission regression'; END IF;
END $verify$;