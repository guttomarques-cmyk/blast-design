-- Extend scoped record storage and reserve provider usage under the account lock.
begin;
set local lock_timeout='5s';
alter table bd_commercial_private.module_records drop constraint module_records_module_check;
alter table bd_commercial_private.module_records add constraint module_records_module_check check(module in ('Ficha do Projeto','Bancadas','Perfuração','Controle de Qualidade da Perfuração','Comparativo Planejado × Executado','Carregamento','Pós-Detonação','Sismografia','Gestão de Custos','Engenharia Inteligente','Engenharia de Fragmentação','Biblioteca Técnica','Rascunho de Engenharia'));
create or replace function bd_commercial_private.module_request(
 p_account uuid,p_project uuid,p_module text,p_action text,p_record uuid,p_payload jsonb,p_revision integer,p_after uuid,p_limit integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); member_role text; active_account boolean; verified boolean; project_archived boolean;
 writable boolean; manageable boolean; item bd_commercial_private.module_records%rowtype;
 rows_json jsonb; next_cursor uuid; result jsonb;
begin
 if actor is null or p_account is null or p_project is null or p_module is null or p_action is null
 or p_module not in ('Ficha do Projeto','Bancadas','Perfuração','Controle de Qualidade da Perfuração','Comparativo Planejado × Executado','Carregamento','Pós-Detonação','Sismografia','Gestão de Custos','Engenharia Inteligente','Engenharia de Fragmentação','Biblioteca Técnica','Rascunho de Engenharia')
 or p_action not in ('list','create','update','archive') then return jsonb_build_object('status','invalid');end if;
 if exists(select 1 from public.bd_profiles where user_id=actor)
 or not exists(select 1 from public.bd_commercial_account_members where account_id=p_account and user_id=actor and active and not portal_only) then
  return jsonb_build_object('status','denied');
 end if;
 select a.active,coalesce(a.billing_status='paid' and a.provider_environment='production' and a.verified_at>=now()-interval '48 hours'
  and a.verified_at<=now() and a.coverage_until>now(),false)
 into active_account,verified from public.bd_commercial_accounts a where a.id=p_account for update;
 if not found or not active_account or not verified then return jsonb_build_object('status','denied');end if;
 select role into member_role from public.bd_commercial_account_members where account_id=p_account and user_id=actor and active and not portal_only;
 if member_role is null then return jsonb_build_object('status','denied');end if;
 select archived into project_archived from bd_commercial_private.projects where account_id=p_account and id=p_project;
 if not found then return jsonb_build_object('status','denied');end if;
 writable:=not project_archived and member_role in ('owner','manager','member');
 manageable:=not project_archived and member_role in ('owner','manager');
 if p_action='list' then
  if p_record is not null or p_payload is not null or p_revision is not null or p_limit is null or p_limit not between 1 and 10 then return jsonb_build_object('status','invalid');end if;
  with fetched as (
   select r.id,r.payload,r.revision,r.created_at from bd_commercial_private.module_records r
    where r.account_id=p_account and r.project_id=p_project and r.module=p_module and not r.archived and (p_module<>'Rascunho de Engenharia' or r.created_by=actor)
    and (p_after is null or r.id>p_after) order by r.id limit p_limit+1
  ), page as (select * from fetched order by id limit p_limit)
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'payload',payload,'revision',revision,'createdAt',created_at) order by id),'[]'::jsonb),
   case when (select count(*) from fetched)>p_limit then (array_agg(id order by id desc))[1] else null end into rows_json,next_cursor from page;
  return jsonb_build_object('status','ok','records',rows_json,'nextCursor',next_cursor,'canWrite',writable,'canArchive',manageable);
 end if;
 if not writable or p_record is null or p_after is not null then return jsonb_build_object('status','denied');end if;
 if p_action='archive' and not manageable and p_module<>'Rascunho de Engenharia' then return jsonb_build_object('status','denied');end if;
 if p_action in ('create','update') and (p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>2097152) then return jsonb_build_object('status','invalid');end if;
 if (p_action='create' and p_revision is not null) or (p_action<>'create' and (p_revision is null or p_revision<1)) or (p_action='archive' and p_payload is not null) then return jsonb_build_object('status','invalid');end if;
 select * into item from bd_commercial_private.module_records r where r.account_id=p_account and r.project_id=p_project and r.module=p_module and r.id=p_record and (p_module<>'Rascunho de Engenharia' or r.created_by=actor) for update;
 if p_action='create' then
  if found then
   if item.archived or item.payload<>p_payload then return jsonb_build_object('status','conflict');end if;
   result:=jsonb_build_object('status','existing');
  else
   -- No implicit upsert: an existing identity must match its original content.
   insert into bd_commercial_private.module_records(account_id,project_id,module,id,payload,created_by)
    values(p_account,p_project,p_module,p_record,p_payload,actor) on conflict do nothing returning * into item;
   if not found then return jsonb_build_object('status','conflict');end if;
   result:=jsonb_build_object('status','created');
  end if;
 else
  if not found or item.archived then return jsonb_build_object('status','denied');end if;
  if item.revision<>p_revision then return jsonb_build_object('status','conflict');end if;
  if p_action='update' then
   update bd_commercial_private.module_records set payload=p_payload,revision=revision+1,updated_at=clock_timestamp()
    where account_id=p_account and project_id=p_project and module=p_module and id=p_record returning * into item;
   result:=jsonb_build_object('status','updated');
  else
   update bd_commercial_private.module_records set archived=true,revision=revision+1,updated_at=clock_timestamp()
    where account_id=p_account and project_id=p_project and module=p_module and id=p_record returning * into item;
   result:=jsonb_build_object('status','archived');
  end if;
 end if;
 return result||jsonb_build_object('record',jsonb_build_object('id',item.id,'payload',item.payload,'revision',item.revision,'createdAt',item.created_at));
end $$;
create function bd_commercial_private.analysis_request(p_account uuid,p_project uuid,p_reserve boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result text;
begin
 if actor is null or p_account is null or p_project is null or p_reserve is null or not public.bd_commercial_capacity_eligible(p_account,actor) then return jsonb_build_object('status','denied');end if;
 perform 1 from public.bd_commercial_accounts where id=p_account for update;
 if not public.bd_commercial_capacity_eligible(p_account,actor) or not exists(select 1 from bd_commercial_private.projects where account_id=p_account and id=p_project and not archived) then return jsonb_build_object('status','denied');end if;
 if not p_reserve then return jsonb_build_object('status','ok');end if;
 -- Each actual provider request requires a distinct reservation; caller cannot supply or replay its ID.
 result:=public.bd_commercial_reserve_capacity(p_account,actor,'analysis',gen_random_uuid());
 return jsonb_build_object('status',result);
end $$;
revoke all on function bd_commercial_private.analysis_request(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function bd_commercial_private.analysis_request(uuid,uuid,boolean) to authenticated;
create function public.bd_commercial_analysis_request(p_account uuid,p_project uuid,p_reserve boolean default false)
returns jsonb language sql security invoker set search_path='' as $$select bd_commercial_private.analysis_request(p_account,p_project,p_reserve)$$;
revoke all on function public.bd_commercial_analysis_request(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.bd_commercial_analysis_request(uuid,uuid,boolean) to authenticated;
commit;
