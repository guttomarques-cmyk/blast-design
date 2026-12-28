-- Isolate authorization helpers from PostgREST's public API.
-- Keep OIDs (RLS dependencies), original ACLs, bodies and volatility.
CREATE SCHEMA bd_access_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA bd_access_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA bd_access_private TO authenticated, service_role;
ALTER FUNCTION public.bd_is_admin() SET SCHEMA bd_access_private;
ALTER FUNCTION public.bd_can_view_project(uuid) SET SCHEMA bd_access_private;
ALTER FUNCTION public.usuario_pertence_empresa(uuid) SET SCHEMA bd_access_private;
DO $rewrite$
DECLARE f regprocedure; d text;
BEGIN
  FOREACH f IN ARRAY ARRAY['bd_access_private.bd_can_view_project(uuid)'::regprocedure,'public.bd_create_demo_invite(integer)'::regprocedure,'public.bd_list_demo_invites()'::regprocedure,'public.bd_revoke_demo_invite(uuid)'::regprocedure] LOOP
    d:=pg_get_functiondef(f);
    IF position('public.bd_is_admin()' IN d)=0 THEN RAISE EXCEPTION 'Unexpected dependency for %',f; END IF;
    EXECUTE replace(d,'public.bd_is_admin()','bd_access_private.bd_is_admin()');
  END LOOP;
END $rewrite$;
DO $verify$
DECLARE admin_id uuid; count_visible bigint;
BEGIN
  IF has_schema_privilege('anon','bd_access_private','USAGE') OR NOT has_schema_privilege('authenticated','bd_access_private','USAGE') OR to_regprocedure('public.bd_is_admin()') IS NOT NULL OR to_regprocedure('public.bd_can_view_project(uuid)') IS NOT NULL OR to_regprocedure('public.usuario_pertence_empresa(uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Unexpected helper exposure'; END IF;
  SELECT user_id INTO admin_id FROM public.bd_profiles WHERE active AND role='admin' LIMIT 1;
  IF admin_id IS NULL THEN RAISE EXCEPTION 'No admin for validation'; END IF;
  PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
  PERFORM set_config('request.jwt.claims',json_build_object('sub',admin_id,'role','authenticated')::text,true);
  SET LOCAL ROLE authenticated;
  IF NOT bd_access_private.bd_is_admin() THEN RAISE EXCEPTION 'Admin helper regression'; END IF;
  SELECT count(*) INTO count_visible FROM public.bd_profiles WHERE user_id=admin_id;
  IF count_visible<>1 THEN RAISE EXCEPTION 'Admin RLS regression'; END IF;
  PERFORM count(*) FROM public.bd_list_demo_invites();
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
  SET LOCAL ROLE authenticated;
  IF bd_access_private.bd_is_admin() OR bd_access_private.bd_can_view_project('00000000-0000-0000-0000-000000000001') OR bd_access_private.usuario_pertence_empresa('00000000-0000-0000-0000-000000000001') THEN RAISE EXCEPTION 'Unexpected access'; END IF;
  IF EXISTS(SELECT 1 FROM public.bd_profiles WHERE user_id=admin_id) THEN RAISE EXCEPTION 'Profile leaked'; END IF;
  BEGIN
    PERFORM public.bd_list_demo_invites();
    RAISE EXCEPTION 'Non-admin invite list permitted' USING ERRCODE='XX000';
  EXCEPTION WHEN raise_exception THEN NULL; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
END $verify$;