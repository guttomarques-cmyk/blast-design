-- Reversão de schema restrita ao Portal do Cliente.
-- Snapshot do catálogo do banco brasileiro de 24/12/2026; não contém linhas de clientes, credenciais ou arquivos.
-- Usar apenas para reverter portal-client-access-hardening.sql aplicado sobre este estado.
begin;
set local lock_timeout = '5s';
set local search_path = public, storage, pg_catalog;

drop policy if exists "bd_companies_client_read" on "public"."bd_companies";
create policy "bd_companies_client_read" on "public"."bd_companies" as PERMISSIVE for SELECT to "authenticated" using ((EXISTS ( SELECT 1
   FROM bd_profiles p
  WHERE ((p.user_id = ( SELECT auth.uid() AS uid)) AND (p.company_id = bd_companies.id) AND (p.active = true)))));

drop policy if exists "Clients can read shared operational records" on "public"."bd_operational_records";
create policy "Clients can read shared operational records" on "public"."bd_operational_records" as PERMISSIVE for SELECT to "authenticated" using ((EXISTS ( SELECT 1
   FROM bd_portal_projects pr
  WHERE ((pr.operational_project_id = COALESCE(bd_operational_records.project_id, bd_operational_records.id)) AND bd_can_view_project(pr.id)))));

drop policy if exists "Users can delete their own operational records" on "public"."bd_operational_records";
create policy "Users can delete their own operational records" on "public"."bd_operational_records" as PERMISSIVE for DELETE to "authenticated" using ((auth.uid() = owner_id));

drop policy if exists "Users can insert their own operational records" on "public"."bd_operational_records";
create policy "Users can insert their own operational records" on "public"."bd_operational_records" as PERMISSIVE for INSERT to "authenticated" with check ((auth.uid() = owner_id));

drop policy if exists "Users can read their own operational records" on "public"."bd_operational_records";
create policy "Users can read their own operational records" on "public"."bd_operational_records" as PERMISSIVE for SELECT to "authenticated" using ((auth.uid() = owner_id));

drop policy if exists "Users can update their own operational records" on "public"."bd_operational_records";
create policy "Users can update their own operational records" on "public"."bd_operational_records" as PERMISSIVE for UPDATE to "authenticated" using ((auth.uid() = owner_id)) with check ((auth.uid() = owner_id));

drop policy if exists "bd_access_self_read" on "public"."bd_project_access";
create policy "bd_access_self_read" on "public"."bd_project_access" as PERMISSIVE for SELECT to "authenticated" using (((user_id = ( SELECT auth.uid() AS uid)) AND (can_view = true)));

drop policy if exists "bd_storage_client_read" on "storage"."objects";
create policy "bd_storage_client_read" on "storage"."objects" as PERMISSIVE for SELECT to "authenticated" using (((bucket_id = 'bd-client-files'::text) AND (EXISTS ( SELECT 1
   FROM ((((bd_project_files f
     JOIN bd_portal_projects pr ON ((pr.id = f.project_id)))
     JOIN bd_project_access a ON ((a.project_id = f.project_id)))
     JOIN bd_profiles p ON ((p.user_id = a.user_id)))
     JOIN bd_companies c ON ((c.id = pr.company_id)))
  WHERE ((f.storage_path = objects.name) AND ((f.project_id)::text = lower((storage.foldername(objects.name))[1])) AND f.downloadable AND pr.allow_downloads AND pr.published AND (a.user_id = ( SELECT auth.uid() AS uid)) AND a.can_view AND a.can_download AND p.active AND (p.role = 'client'::text) AND (p.company_id = pr.company_id) AND c.active)))));

CREATE OR REPLACE FUNCTION public.bd_can_view_project(project_uuid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT public.bd_is_admin() OR EXISTS (
 SELECT 1 FROM public.bd_project_access a JOIN public.bd_profiles p ON p.user_id=a.user_id JOIN public.bd_portal_projects pr ON pr.id=a.project_id JOIN public.bd_companies c ON c.id=pr.company_id
 WHERE a.project_id=project_uuid AND a.user_id=(SELECT auth.uid()) AND a.can_view AND p.active AND p.role='client' AND pr.published AND pr.company_id=p.company_id AND c.active);
$function$;
revoke all on function public."bd_can_view_project"(project_uuid uuid) from public, anon, authenticated, service_role;
grant execute on function public."bd_can_view_project"(project_uuid uuid) to anon;
grant execute on function public."bd_can_view_project"(project_uuid uuid) to authenticated;
grant execute on function public."bd_can_view_project"(project_uuid uuid) to service_role;

CREATE OR REPLACE FUNCTION public.bd_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
      select 1
          from public.bd_profiles p
              where p.user_id = (select auth.uid())
                    and p.role = 'admin'
                          and p.active = true
                            );
                            $function$;
revoke all on function public."bd_is_admin"() from public, anon, authenticated, service_role;
grant execute on function public."bd_is_admin"() to anon;
grant execute on function public."bd_is_admin"() to authenticated;
grant execute on function public."bd_is_admin"() to service_role;

drop function if exists public.bd_client_operational_summary(uuid);
commit;
