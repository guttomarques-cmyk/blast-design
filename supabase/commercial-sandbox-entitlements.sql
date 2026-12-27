-- Shadow quota API for integration tests ONLY. No changes to legacy module tables.
begin;
create function public.bd_sb_account_status(p_tenant uuid,p_actor uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
   'tenantId',t.id,'planId',t.plan_id,'period',t.period,'role',m.role,
   'active',public.bd_sb_can_use(t.id,m.user_id),
   'limits',jsonb_build_object(
      'users',case t.plan_id when 'profissional' then 1 when 'empresarial' then 10 else 50 end,
      'projects',case t.plan_id when 'profissional' then 10 when 'empresarial' then 50 else null end,
      'aiAnalyses',case t.plan_id when 'profissional' then 20 when 'empresarial' then 100 else 500 end),
   'usage',jsonb_build_object(
      'users',(select count(*) from public.bd_sb_members x where x.tenant_id=t.id),
      'projects',(select count(*) from public.bd_sb_project_slots x where x.tenant_id=t.id and not x.archived),
      'aiAnalyses',(select count(*) from public.bd_sb_ai_usage x where x.tenant_id=t.id and x.usage_month=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date))
 )
 from public.bd_sb_tenants t join public.bd_sb_members m on m.tenant_id=t.id
 where t.id=p_tenant and m.user_id=p_actor;
$$;

-- Archiving is a management operation, serialized with create/reservations.
create function public.bd_sb_archive_project(p_tenant uuid,p_actor uuid,p_project uuid)
returns text language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 perform 1 from public.bd_sb_tenants where id=p_tenant for update;
 if not found or not public.bd_sb_can_use(p_tenant,p_actor) or not exists(
   select 1 from public.bd_sb_members where tenant_id=p_tenant and user_id=p_actor and role in ('owner','manager')
 ) then return 'denied';end if;
 update public.bd_sb_project_slots set archived=true
 where tenant_id=p_tenant and project_id=p_project and not archived;
 get diagnostics n=row_count;
 if n=1 then return 'archived';end if;
 if exists(select 1 from public.bd_sb_project_slots where tenant_id=p_tenant and project_id=p_project and archived) then return 'existing';end if;
 return 'not_found';
end $$;
create function public.bd_sb_remove_member(p_tenant uuid,p_actor uuid,p_user uuid)
returns text language plpgsql security invoker set search_path='' as $$
declare actor_role text; target_role text;
begin
 perform 1 from public.bd_sb_tenants where id=p_tenant for update;
 if not found or not public.bd_sb_can_use(p_tenant,p_actor) then return 'denied';end if;
 select role into actor_role from public.bd_sb_members where tenant_id=p_tenant and user_id=p_actor;
 if actor_role is null or actor_role not in ('owner','manager') then return 'denied';end if;
 select role into target_role from public.bd_sb_members where tenant_id=p_tenant and user_id=p_user;
 if target_role is null then return 'not_found';end if;
 if target_role='owner' or p_user=p_actor or (actor_role='manager' and target_role='manager') then return 'denied';end if;
 delete from public.bd_sb_members where tenant_id=p_tenant and user_id=p_user;
 return 'removed';
end $$;
do $$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in
 ('bd_sb_account_status','bd_sb_archive_project','bd_sb_remove_member') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;
commit;
