-- Defense in depth: revoke client grants that are already blocked by RLS.
DO $guard$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['bancadas','bd_companies','bd_croqui_documents','bd_engineering_library','bd_operational_records','bd_portal_projects','bd_profiles','bd_project_access','bd_project_files','croquis','empresa_usuarios','empresas','furos','projetos','relatorios','revisoes','usuarios'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=t AND c.relrowsecurity)
     OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND permissive='PERMISSIVE' AND ('anon'=ANY(roles) OR 'public'=ANY(roles)))
  THEN RAISE EXCEPTION 'Unexpected public policy on %',t; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND permissive='PERMISSIVE' AND ('authenticated'=ANY(roles) OR 'public'=ANY(roles)) AND ((tablename='bd_croqui_documents' AND cmd IN ('DELETE','ALL')) OR (tablename IN ('empresa_usuarios','empresas') AND cmd IN ('INSERT','UPDATE','DELETE','ALL')) OR (tablename='usuarios' AND cmd IN ('INSERT','DELETE','ALL')))) THEN RAISE EXCEPTION 'Unexpected authenticated policy'; END IF;
END $guard$;
REVOKE ALL PRIVILEGES ON TABLE public.bancadas, public.bd_companies, public.bd_croqui_documents, public.bd_engineering_library, public.bd_operational_records, public.bd_portal_projects, public.bd_profiles, public.bd_project_access, public.bd_project_files, public.croquis, public.empresa_usuarios, public.empresas, public.furos, public.projetos, public.relatorios, public.revisoes, public.usuarios FROM anon;
REVOKE DELETE ON TABLE public.bd_croqui_documents FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.empresa_usuarios, public.empresas FROM authenticated;
REVOKE INSERT, DELETE ON TABLE public.usuarios FROM authenticated;
-- Future application objects: explicit grants only. Keep existing service_role defaults.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
NOTIFY pgrst, 'reload schema';