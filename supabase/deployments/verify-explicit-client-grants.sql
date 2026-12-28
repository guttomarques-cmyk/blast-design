-- Regression only; probe objects and claims are rolled back.
BEGIN;
CREATE TABLE public.bd_acl_probe_20261228(id bigint);
CREATE SEQUENCE public.bd_acl_probe_seq_20261228;
CREATE FUNCTION public.bd_acl_probe_fn_20261228() RETURNS boolean LANGUAGE sql AS 'select true';
DO $verify$
DECLARE t regclass; r text; u uuid;
BEGIN
 FOREACH t IN ARRAY ARRAY(SELECT c.oid::regclass FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p')) LOOP
  IF has_table_privilege('anon',t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'Anonymous table access: %',t; END IF;
 END LOOP;
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
  IF has_table_privilege(r,'public.bd_acl_probe_20261228','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_sequence_privilege(r,'public.bd_acl_probe_seq_20261228','USAGE,SELECT,UPDATE') OR has_function_privilege(r,'public.bd_acl_probe_fn_20261228()','EXECUTE') THEN RAISE EXCEPTION 'Default grant leak for %',r; END IF;
 END LOOP;
 IF NOT has_table_privilege('authenticated','public.bd_operational_records','SELECT') OR NOT has_table_privilege('authenticated','public.bd_croqui_documents','UPDATE') OR has_table_privilege('authenticated','public.bd_croqui_documents','DELETE') OR NOT has_table_privilege('authenticated','public.empresa_usuarios','SELECT') OR has_table_privilege('authenticated','public.empresa_usuarios','UPDATE') OR NOT has_table_privilege('authenticated','public.usuarios','UPDATE') THEN RAISE EXCEPTION 'Unexpected authenticated privileges'; END IF;
 IF NOT has_function_privilege('anon','public.bd_check_demo_invite(text)','EXECUTE') OR NOT has_function_privilege('anon','public.bd_redeem_demo_invite(text)','EXECUTE') THEN RAISE EXCEPTION 'Demo grant regression'; END IF;
 SELECT user_id INTO u FROM public.bd_profiles WHERE role='admin' AND active LIMIT 1;
 IF u IS NULL THEN RAISE EXCEPTION 'No administrator'; END IF;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',u,'role','authenticated')::text,true);
 SET LOCAL ROLE authenticated;
 IF NOT EXISTS(SELECT 1 FROM public.bd_profiles WHERE user_id=u) THEN RAISE EXCEPTION 'Administrator regression'; END IF;
 PERFORM count(*) FROM public.bd_list_demo_invites();
 RESET ROLE;
 PERFORM set_config('request.jwt.claim.sub','',true);
 PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
 SET LOCAL ROLE anon;
 IF public.bd_check_demo_invite('invalid')->>'valid' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Demo regression'; END IF;
 RESET ROLE;
END $verify$;
ROLLBACK;
