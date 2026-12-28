-- Read-only, non-login owner for the client summary. No access to record payloads.
CREATE ROLE bd_portal_summary_rpc NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT bd_portal_summary_rpc TO postgres WITH SET TRUE;
GRANT USAGE, CREATE ON SCHEMA bd_rpc_private TO bd_portal_summary_rpc;
GRANT USAGE ON SCHEMA public,bd_access_private TO bd_portal_summary_rpc;
CREATE FUNCTION bd_access_private.bd_portal_summary_actor() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$ SELECT auth.uid() $fn$;
REVOKE ALL ON FUNCTION bd_access_private.bd_portal_summary_actor() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bd_access_private.bd_portal_summary_actor() TO bd_portal_summary_rpc;
GRANT SELECT (id,company_id,operational_project_id,published) ON public.bd_portal_projects TO bd_portal_summary_rpc;
GRANT SELECT (id,active) ON public.bd_companies TO bd_portal_summary_rpc;
GRANT SELECT (project_id,user_id,can_view) ON public.bd_project_access TO bd_portal_summary_rpc;
GRANT SELECT (user_id,active,role,company_id) ON public.bd_profiles TO bd_portal_summary_rpc;
GRANT SELECT (id,owner_id,module,project_id,created_at) ON public.bd_operational_records TO bd_portal_summary_rpc;
-- All associations must remain visible to the private role for the existing ambiguous-company denial.
-- Only the fixed, identity-checked aggregate is returned to the API caller.
CREATE POLICY bd_summary_rpc_projects ON public.bd_portal_projects FOR SELECT TO bd_portal_summary_rpc USING ((SELECT bd_access_private.bd_portal_summary_actor()) IS NOT NULL);
CREATE POLICY bd_summary_rpc_companies ON public.bd_companies FOR SELECT TO bd_portal_summary_rpc USING (active AND (SELECT bd_access_private.bd_portal_summary_actor()) IS NOT NULL);
CREATE POLICY bd_summary_rpc_access ON public.bd_project_access FOR SELECT TO bd_portal_summary_rpc USING (user_id=(SELECT bd_access_private.bd_portal_summary_actor()));
CREATE POLICY bd_summary_rpc_profile ON public.bd_profiles FOR SELECT TO bd_portal_summary_rpc USING (user_id=(SELECT bd_access_private.bd_portal_summary_actor()));
CREATE POLICY bd_summary_rpc_records ON public.bd_operational_records FOR SELECT TO bd_portal_summary_rpc USING ((SELECT bd_access_private.bd_portal_summary_actor()) IS NOT NULL AND module IN ('Projetos','Bancadas','Perfuração','Carregamento','Projeto Visual 2D e 3D'));
CREATE OR REPLACE FUNCTION bd_rpc_private.bd_client_operational_summary(project_uuid uuid)
 RETURNS TABLE(module text, record_count bigint, last_recorded_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select r.module, count(*) as record_count, max(r.created_at) as last_recorded_at
  from public.bd_portal_projects pr
  join public.bd_companies c on c.id = pr.company_id and c.active = true
  join public.bd_project_access a on a.project_id = pr.id
  join public.bd_profiles p on p.user_id = a.user_id
  join public.bd_operational_records base
    on base.id = pr.operational_project_id and base.module = 'Projetos'
  join public.bd_operational_records r
    on r.project_id = base.id and r.owner_id = base.owner_id
  where pr.id = project_uuid
    and pr.published = true
    and a.user_id = (select bd_access_private.bd_portal_summary_actor())
    and a.can_view = true
    and p.active = true
    and p.role = 'client'
    and p.company_id = pr.company_id
    and r.id <> base.id
    and r.module in ('Bancadas', 'Perfuração', 'Carregamento', 'Projeto Visual 2D e 3D')
    -- Um vínculo ambíguo entre empresas não disponibiliza o resumo.
    and not exists (
      select 1 from public.bd_portal_projects other
      where other.operational_project_id = pr.operational_project_id
        and other.company_id <> pr.company_id
    )
  group by r.module
  order by r.module;
$function$
;
ALTER FUNCTION bd_rpc_private.bd_client_operational_summary(uuid) OWNER TO bd_portal_summary_rpc;
REVOKE ALL ON FUNCTION bd_rpc_private.bd_client_operational_summary(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bd_rpc_private.bd_client_operational_summary(uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.bd_client_operational_summary(project_uuid uuid) RETURNS TABLE(module text, record_count bigint, last_recorded_at timestamp with time zone) LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$ SELECT * FROM bd_rpc_private.bd_client_operational_summary(project_uuid) $fn$;
REVOKE ALL ON FUNCTION public.bd_client_operational_summary(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.bd_client_operational_summary(uuid) TO authenticated,service_role;
REVOKE CREATE ON SCHEMA bd_rpc_private FROM bd_portal_summary_rpc;
NOTIFY pgrst, 'reload schema';