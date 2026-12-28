-- Dedicated non-login roles: neither role is granted to API callers.
CREATE ROLE bd_demo_token_rpc NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE bd_demo_admin_rpc NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT bd_demo_token_rpc, bd_demo_admin_rpc TO postgres WITH SET TRUE;
CREATE SCHEMA bd_rpc_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA bd_rpc_private FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA bd_rpc_private TO anon, authenticated, service_role;
GRANT USAGE, CREATE ON SCHEMA bd_rpc_private TO bd_demo_token_rpc, bd_demo_admin_rpc;
GRANT USAGE ON SCHEMA public TO bd_demo_token_rpc, bd_demo_admin_rpc;
GRANT USAGE ON SCHEMA bd_access_private TO bd_demo_admin_rpc;
GRANT EXECUTE ON FUNCTION bd_access_private.bd_is_admin() TO bd_demo_admin_rpc;
-- The platform-managed auth schema cannot be delegated by postgres; only this restricted helper exposes the validated caller to the non-login admin role.
CREATE FUNCTION bd_access_private.bd_demo_admin_actor() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$ SELECT CASE WHEN bd_access_private.bd_is_admin() THEN auth.uid() ELSE NULL END $fn$;
REVOKE ALL ON FUNCTION bd_access_private.bd_demo_admin_actor() FROM PUBLIC, anon, authenticated,service_role;
GRANT EXECUTE ON FUNCTION bd_access_private.bd_demo_admin_actor() TO bd_demo_admin_rpc;
-- Column allowlists: no DELETE, no access to unrelated relations, no token hash reads for administrative RPCs.
GRANT SELECT (token_hash,duration_minutes,created_at,first_used_at,expires_at,revoked_at), UPDATE (first_used_at,expires_at) ON public.bd_demo_invites TO bd_demo_token_rpc;
GRANT SELECT (id,duration_minutes,created_at,first_used_at,expires_at,revoked_at), INSERT (token_hash,duration_minutes,created_by), UPDATE (revoked_at) ON public.bd_demo_invites TO bd_demo_admin_rpc;
CREATE POLICY bd_demo_token_rpc_read ON public.bd_demo_invites FOR SELECT TO bd_demo_token_rpc USING (revoked_at IS NULL);
CREATE POLICY bd_demo_token_rpc_redeem ON public.bd_demo_invites FOR UPDATE TO bd_demo_token_rpc USING (revoked_at IS NULL AND (expires_at>now() OR (expires_at IS NULL AND first_used_at IS NULL AND created_at>now()-interval '24 hours'))) WITH CHECK (revoked_at IS NULL AND first_used_at IS NOT NULL AND expires_at IS NOT NULL);
CREATE POLICY bd_demo_admin_rpc_read ON public.bd_demo_invites FOR SELECT TO bd_demo_admin_rpc USING ((SELECT bd_access_private.bd_is_admin()));
CREATE POLICY bd_demo_admin_rpc_insert ON public.bd_demo_invites FOR INSERT TO bd_demo_admin_rpc WITH CHECK ((SELECT bd_access_private.bd_demo_admin_actor())=created_by);
CREATE POLICY bd_demo_admin_rpc_revoke ON public.bd_demo_invites FOR UPDATE TO bd_demo_admin_rpc USING ((SELECT bd_access_private.bd_is_admin())) WITH CHECK ((SELECT bd_access_private.bd_is_admin()));
-- No active legacy MD5 token may be broken by removing the fallback.
DO $guard$ BEGIN IF EXISTS(SELECT 1 FROM public.bd_demo_invites WHERE length(token_hash)=32 AND revoked_at IS NULL AND (expires_at>now() OR (expires_at IS NULL AND first_used_at IS NULL AND created_at>now()-interval '24 hours'))) THEN RAISE EXCEPTION 'Active legacy invitation; stop'; END IF; END $guard$;
CREATE FUNCTION bd_rpc_private.bd_check_demo_invite(p_token text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_expires timestamptz; v_duration smallint;
BEGIN
 IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN jsonb_build_object('valid',false); END IF;
 SELECT expires_at,duration_minutes INTO v_expires,v_duration FROM public.bd_demo_invites WHERE token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') AND revoked_at IS NULL AND expires_at>now();
 IF NOT FOUND THEN RETURN jsonb_build_object('valid',false); END IF;
 RETURN jsonb_build_object('valid',true,'expires_at',v_expires,'duration_minutes',v_duration);
END $fn$;
CREATE FUNCTION bd_rpc_private.bd_redeem_demo_invite(p_token text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_expires timestamptz; v_duration smallint;
BEGIN
 IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN jsonb_build_object('valid',false); END IF;
 UPDATE public.bd_demo_invites SET first_used_at=coalesce(first_used_at,now()),expires_at=coalesce(expires_at,now()+(duration_minutes*interval '1 minute'))
 WHERE token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') AND revoked_at IS NULL AND (expires_at>now() OR (expires_at IS NULL AND first_used_at IS NULL AND created_at>now()-interval '24 hours'))
 RETURNING expires_at,duration_minutes INTO v_expires,v_duration;
 IF NOT FOUND THEN RETURN jsonb_build_object('valid',false); END IF;
 RETURN jsonb_build_object('valid',true,'expires_at',v_expires,'duration_minutes',v_duration);
END $fn$;
CREATE OR REPLACE FUNCTION bd_rpc_private.bd_create_demo_invite(p_duration_minutes integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_token text; v_id uuid;
BEGIN
 IF NOT bd_access_private.bd_is_admin() THEN RAISE EXCEPTION 'Apenas administradores podem criar convites.'; END IF;
 IF p_duration_minutes IS NULL OR p_duration_minutes NOT IN (10,15,30) THEN RAISE EXCEPTION 'Duração inválida.'; END IF;
 v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
 INSERT INTO public.bd_demo_invites(token_hash,duration_minutes,created_by) VALUES (encode(sha256(convert_to(v_token,'UTF8')),'hex'),p_duration_minutes,(SELECT bd_access_private.bd_demo_admin_actor())) RETURNING id INTO v_id;
 RETURN jsonb_build_object('id',v_id,'token',v_token,'duration_minutes',p_duration_minutes);
END;$function$
;
CREATE OR REPLACE FUNCTION bd_rpc_private.bd_list_demo_invites()
 RETURNS TABLE(id uuid, duration_minutes smallint, created_at timestamp with time zone, first_used_at timestamp with time zone, expires_at timestamp with time zone, revoked_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                                                                                           begin
                                                                                                             if not bd_access_private.bd_is_admin() then raise exception 'Apenas administradores podem consultar convites.'; end if;
                                                                                                               return query select i.id,i.duration_minutes,i.created_at,i.first_used_at,i.expires_at,i.revoked_at
                                                                                                                   from public.bd_demo_invites i order by i.created_at desc limit 30;
                                                                                                                   end;
                                                                                                                   $function$
;
CREATE OR REPLACE FUNCTION bd_rpc_private.bd_revoke_demo_invite(p_invite_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
                                                                                                                   begin
                                                                                                                     if not bd_access_private.bd_is_admin() then raise exception 'Apenas administradores podem cancelar convites.'; end if;
                                                                                                                       update public.bd_demo_invites set revoked_at=now()
                                                                                                                          where id=p_invite_id and revoked_at is null;
                                                                                                                            return found;
                                                                                                                            end;
                                                                                                                            $function$
;
ALTER FUNCTION bd_rpc_private.bd_check_demo_invite(text) OWNER TO bd_demo_token_rpc;
REVOKE ALL ON FUNCTION bd_rpc_private.bd_check_demo_invite(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION bd_rpc_private.bd_check_demo_invite(text) TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.bd_check_demo_invite(p_token text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT bd_rpc_private.bd_check_demo_invite(p_token) $fn$;
REVOKE ALL ON FUNCTION public.bd_check_demo_invite(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.bd_check_demo_invite(text) TO anon, authenticated, service_role;
ALTER FUNCTION bd_rpc_private.bd_redeem_demo_invite(text) OWNER TO bd_demo_token_rpc;
REVOKE ALL ON FUNCTION bd_rpc_private.bd_redeem_demo_invite(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION bd_rpc_private.bd_redeem_demo_invite(text) TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.bd_redeem_demo_invite(p_token text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT bd_rpc_private.bd_redeem_demo_invite(p_token) $fn$;
REVOKE ALL ON FUNCTION public.bd_redeem_demo_invite(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.bd_redeem_demo_invite(text) TO anon, authenticated, service_role;
ALTER FUNCTION bd_rpc_private.bd_create_demo_invite(integer) OWNER TO bd_demo_admin_rpc;
REVOKE ALL ON FUNCTION bd_rpc_private.bd_create_demo_invite(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION bd_rpc_private.bd_create_demo_invite(integer) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.bd_create_demo_invite(p_duration_minutes integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT bd_rpc_private.bd_create_demo_invite(p_duration_minutes) $fn$;
REVOKE ALL ON FUNCTION public.bd_create_demo_invite(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.bd_create_demo_invite(integer) TO authenticated, service_role;
ALTER FUNCTION bd_rpc_private.bd_list_demo_invites() OWNER TO bd_demo_admin_rpc;
REVOKE ALL ON FUNCTION bd_rpc_private.bd_list_demo_invites() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION bd_rpc_private.bd_list_demo_invites() TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.bd_list_demo_invites() RETURNS TABLE(id uuid, duration_minutes smallint, created_at timestamp with time zone, first_used_at timestamp with time zone, expires_at timestamp with time zone, revoked_at timestamp with time zone) LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT * FROM bd_rpc_private.bd_list_demo_invites() $fn$;
REVOKE ALL ON FUNCTION public.bd_list_demo_invites() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.bd_list_demo_invites() TO authenticated, service_role;
ALTER FUNCTION bd_rpc_private.bd_revoke_demo_invite(uuid) OWNER TO bd_demo_admin_rpc;
REVOKE ALL ON FUNCTION bd_rpc_private.bd_revoke_demo_invite(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION bd_rpc_private.bd_revoke_demo_invite(uuid) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.bd_revoke_demo_invite(p_invite_id uuid) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT bd_rpc_private.bd_revoke_demo_invite(p_invite_id) $fn$;
REVOKE ALL ON FUNCTION public.bd_revoke_demo_invite(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.bd_revoke_demo_invite(uuid) TO authenticated, service_role;
REVOKE CREATE ON SCHEMA bd_rpc_private FROM bd_demo_token_rpc, bd_demo_admin_rpc;
NOTIFY pgrst, 'reload schema';