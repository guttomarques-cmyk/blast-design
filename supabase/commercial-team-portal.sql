-- Add isolated commercial team and authenticated customer access.
begin;
set local lock_timeout='5s';
alter table public.bd_commercial_account_members add column portal_only boolean not null default false check(not portal_only or role='viewer');
create or replace function bd_commercial_private.project_request(
 p_account uuid,p_action text,p_project uuid,p_title text,p_revision integer,p_after uuid,p_limit integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); member_role text; account_active boolean; item bd_commercial_private.projects%rowtype;
 title_value text:=btrim(p_title); capacity text; entries jsonb; next_cursor uuid; page_size integer;
 result jsonb; paid boolean;
begin
 if actor is null or p_account is null or p_action is null or p_action not in ('list','create','rename','archive') then
  return jsonb_build_object('status','denied','operationalAccessGranted',false);
 end if;
 -- Do not route a legacy administrator or an inactive portal profile into a commercial account.
 if exists(select 1 from public.bd_profiles p where p.user_id=actor) then
  return jsonb_build_object('status','denied','operationalAccessGranted',false);
 end if;
 -- Reject unrelated actors before locking any target account, then re-check the
 -- membership under the account lock to close the authorization race.
 if not exists(select 1 from public.bd_commercial_account_members m
  where m.account_id=p_account and m.user_id=actor and m.active and not m.portal_only) then
  return jsonb_build_object('status','denied','operationalAccessGranted',false);
 end if;
 -- Row lock prevents a concurrent member removal, downgrade or cancellation while a write is committed.
 select a.active into account_active from public.bd_commercial_accounts a where a.id=p_account for update;
 if not found or account_active is distinct from true then
  return jsonb_build_object('status','denied','operationalAccessGranted',false);
 end if;
 select m.role into member_role from public.bd_commercial_account_members m
  where m.account_id=p_account and m.user_id=actor and m.active and not m.portal_only;
 if member_role is null then return jsonb_build_object('status','denied','operationalAccessGranted',false);end if;
 paid:=coalesce(public.bd_commercial_capacity_eligible(p_account,actor),false);

 -- Members retain read-only access to their own project metadata during a billing
 -- lapse. Account suspension and membership revocation deny even metadata reads.
 if p_action='list' then
  if p_project is not null or p_title is not null or p_revision is not null or p_limit is null or p_limit<1 or p_limit>100 then
   return jsonb_build_object('status','invalid','operationalAccessGranted',false);
  end if;
  page_size:=p_limit;
  with fetched as (
   select id,title,archived,revision from bd_commercial_private.projects
   where account_id=p_account and (p_after is null or id>p_after)
   order by id limit page_size+1
  ), page as (
   select * from fetched order by id limit page_size
  )
  select coalesce(jsonb_agg(jsonb_build_object('projectId',p.id,'title',p.title,'archived',p.archived,'revision',p.revision) order by p.id),'[]'::jsonb),
    (case when (select count(*) from fetched)>page_size then (array_agg(p.id order by p.id desc))[1] else null end)
  into entries,next_cursor from page p;
  return jsonb_build_object('status','ok','projects',entries,'nextCursor',next_cursor,
   'canWrite',paid,'canArchive',paid and member_role in ('owner','manager'),'operationalAccessGranted',false);
 end if;

 if not paid or p_project is null or p_after is not null then
  return jsonb_build_object('status','denied','operationalAccessGranted',false);
 end if;
 if p_action in ('create','rename') and (title_value is null or length(title_value) not between 1 and 160) then
  return jsonb_build_object('status','invalid','operationalAccessGranted',false);
 end if;
 if (p_action='create' and p_revision is not null) or (p_action in ('rename','archive') and (p_revision is null or p_revision<1)) or
    (p_action='archive' and p_title is not null) then
  return jsonb_build_object('status','invalid','operationalAccessGranted',false);
 end if;
 if p_action='archive' and member_role not in ('owner','manager') then
  return jsonb_build_object('status','denied','operationalAccessGranted',false);
 end if;
 select * into item from bd_commercial_private.projects p where p.account_id=p_account and p.id=p_project for update;
 if p_action='create' then
  if found then
   if item.archived or item.title<>title_value then return jsonb_build_object('status','conflict','operationalAccessGranted',false);end if;
   result:=jsonb_build_object('status','existing');
  else
   -- Actual registry insertion and quota consumption are one transaction. A
   -- pre-existing unbound reservation is never treated as a newly created project.
   capacity:=public.bd_commercial_reserve_capacity(p_account,actor,'project',p_project);
   if capacity<>'reserved' then
    return jsonb_build_object('status',case capacity when 'limit' then 'limit' when 'denied' then 'denied' else 'conflict' end,'operationalAccessGranted',false);
   end if;
   insert into bd_commercial_private.projects(account_id,id,title,created_by)
    values(p_account,p_project,title_value,actor) returning * into item;
   result:=jsonb_build_object('status','created');
  end if;
 else
  -- Generic denial for missing/foreign IDs. Only account-scoped rows can be read or written.
  if not found then return jsonb_build_object('status','denied','operationalAccessGranted',false);end if;
  if item.archived then
   if p_action='archive' then result:=jsonb_build_object('status','existing');
   else return jsonb_build_object('status','conflict','operationalAccessGranted',false);end if;
  elsif item.revision<>p_revision then
   return jsonb_build_object('status','conflict','operationalAccessGranted',false);
  elsif p_action='rename' then
   if item.title=title_value then result:=jsonb_build_object('status','existing');
   else
    update bd_commercial_private.projects set title=title_value,revision=revision+1,updated_at=clock_timestamp()
     where account_id=p_account and id=p_project returning * into item;
    result:=jsonb_build_object('status','renamed');
   end if;
  else
   capacity:=public.bd_commercial_release_project(p_account,actor,p_project);
   if capacity<>'released' then return jsonb_build_object('status','conflict','operationalAccessGranted',false);end if;
   update bd_commercial_private.projects set archived=true,revision=revision+1,updated_at=clock_timestamp()
    where account_id=p_account and id=p_project returning * into item;
   result:=jsonb_build_object('status','archived');
  end if;
 end if;
 return result||jsonb_build_object('project',jsonb_build_object('projectId',item.id,'title',item.title,'archived',item.archived,'revision',item.revision),'operationalAccessGranted',false);
end $$;
create or replace function bd_commercial_private.module_request(
 p_account uuid,p_project uuid,p_module text,p_action text,p_record uuid,p_payload jsonb,p_revision integer,p_after uuid,p_limit integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); member_role text; active_account boolean; verified boolean; project_archived boolean;
 writable boolean; manageable boolean; item bd_commercial_private.module_records%rowtype;
 rows_json jsonb; next_cursor uuid; result jsonb;
begin
 if actor is null or p_account is null or p_project is null or p_module is null or p_action is null
 or p_module not in ('Ficha do Projeto','Bancadas','Perfuração','Controle de Qualidade da Perfuração','Comparativo Planejado × Executado','Carregamento','Pós-Detonação','Sismografia','Gestão de Custos')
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
    where r.account_id=p_account and r.project_id=p_project and r.module=p_module and not r.archived
    and (p_after is null or r.id>p_after) order by r.id limit p_limit+1
  ), page as (select * from fetched order by id limit p_limit)
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'payload',payload,'revision',revision,'createdAt',created_at) order by id),'[]'::jsonb),
   case when (select count(*) from fetched)>p_limit then (array_agg(id order by id desc))[1] else null end into rows_json,next_cursor from page;
  return jsonb_build_object('status','ok','records',rows_json,'nextCursor',next_cursor,'canWrite',writable,'canArchive',manageable);
 end if;
 if not writable or p_record is null or p_after is not null then return jsonb_build_object('status','denied');end if;
 if p_action='archive' and not manageable then return jsonb_build_object('status','denied');end if;
 if p_action in ('create','update') and (p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>2097152) then return jsonb_build_object('status','invalid');end if;
 if (p_action='create' and p_revision is not null) or (p_action<>'create' and (p_revision is null or p_revision<1)) or (p_action='archive' and p_payload is not null) then return jsonb_build_object('status','invalid');end if;
 select * into item from bd_commercial_private.module_records r where r.account_id=p_account and r.project_id=p_project and r.module=p_module and r.id=p_record for update;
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
create or replace function bd_commercial_private.bd_commercial_my_account_status()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null then return jsonb_build_object('status','unauthorized','memberships','[]'::jsonb,'operationalAccessGranted',false);end if;
 if exists (select 1 from public.bd_profiles where user_id=actor) then
  return jsonb_build_object('status','existing_profile','memberships','[]'::jsonb,'operationalAccessGranted',false);
 end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'accountId',a.id,'planId',a.plan_id,'role',case when m.portal_only then 'portal' else m.role end,
   'billingState',case when not a.active then 'suspended'
    when a.billing_status='paid' and coalesce(a.provider_environment='production' and
    a.verified_at>=now()-interval '48 hours' and a.verified_at<=now() and a.coverage_until>now(),false) then 'verified'
    when a.billing_status='paid' then 'review_required' else a.billing_status end,
   'limits',case when not m.portal_only then jsonb_build_object('seats',c.seats,'projects',c.projects,'analyses',c.analyses) else null end,
   'usage',case when not m.portal_only then jsonb_build_object(
    'seats',(select count(*) from public.bd_commercial_account_members x where x.account_id=a.id and x.active),
    'projects',(select count(*) from public.bd_commercial_capacity_usage x where x.account_id=a.id and x.kind='project' and not x.released),
    'analyses',(select count(*) from public.bd_commercial_capacity_usage x where x.account_id=a.id and x.kind='analysis' and x.usage_month=date_trunc('month',now() at time zone 'America/Sao_Paulo')::date)) else null end
  ) order by a.id),'[]'::jsonb) into result
 from public.bd_commercial_accounts a join public.bd_commercial_account_members m on m.account_id=a.id
 cross join lateral public.bd_commercial_plan_capacity(a.plan_id) c
 where m.user_id=actor and m.active;
 return jsonb_build_object('status',case when jsonb_array_length(result)>0 then 'account_only' else 'not_enrolled' end,
 'memberships',result,'operationalAccessGranted',false);
end $$;
create table bd_commercial_private.portal_grants(
 account_id uuid not null, project_id uuid not null, user_id uuid not null,
 primary key(account_id,project_id,user_id),
 foreign key(account_id,project_id) references bd_commercial_private.projects(account_id,id) on delete restrict,
 foreign key(account_id,user_id) references public.bd_commercial_account_members(account_id,user_id) on delete cascade
);
create index portal_grants_user_idx on bd_commercial_private.portal_grants(user_id,account_id);
create table bd_commercial_private.team_invites(
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.bd_commercial_accounts(id),
 email text not null check(length(email) between 3 and 254),
 role text not null check(role in ('manager','member','viewer','portal')),
 project_id uuid, token_hash bytea not null unique, expires_at timestamptz not null default now()+interval '48 hours',
 used_at timestamptz, revoked_at timestamptz, created_at timestamptz not null default now(),
 foreign key(account_id,project_id) references bd_commercial_private.projects(account_id,id),
 check((role='portal')=(project_id is not null))
);
create index team_invites_account_idx on bd_commercial_private.team_invites(account_id,created_at desc);
create table bd_commercial_private.portal_documents(
 account_id uuid not null, project_id uuid not null,id uuid not null, title text not null check(length(title) between 1 and 160),
 summary text not null check(length(summary)<=3000), pdf bytea, created_at timestamptz not null default now(), revoked_at timestamptz,
 primary key(account_id,project_id,id),foreign key(account_id,project_id) references bd_commercial_private.projects(account_id,id),
 check(pdf is null or octet_length(pdf)<=2097152)
);
alter table bd_commercial_private.portal_grants enable row level security;
alter table bd_commercial_private.team_invites enable row level security;
alter table bd_commercial_private.portal_documents enable row level security;
revoke all on bd_commercial_private.portal_grants,bd_commercial_private.team_invites,bd_commercial_private.portal_documents from public,anon,authenticated,service_role;

create function bd_commercial_private.team_request(p_account uuid,p_action text,p_email text,p_role text,p_project uuid,p_subject uuid,p_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); role_value text; plan text; capacity integer; invite bd_commercial_private.team_invites%rowtype;
 member_row public.bd_commercial_account_members%rowtype; confirmed_email text; code text; target_role text;
begin
 if actor is null or p_action is null or exists(select 1 from public.bd_profiles where user_id=actor) then return jsonb_build_object('status','denied');end if;
 if p_action='redeem' then
  if p_code is null or p_code !~ '^[0-9a-f]{64}$' then return jsonb_build_object('status','invalid');end if;
  select * into invite from bd_commercial_private.team_invites where token_hash=sha256(convert_to(p_code,'UTF8'));
  if not found then return jsonb_build_object('status','denied');end if;
  select lower(u.email) into confirmed_email from auth.users u where u.id=actor and u.email_confirmed_at is not null;
  if confirmed_email is null or confirmed_email<>invite.email then return jsonb_build_object('status','denied');end if;
  p_account:=invite.account_id;
 elsif p_account is null or not exists(select 1 from public.bd_commercial_account_members where account_id=p_account and user_id=actor and active and not portal_only and role in ('owner','manager')) then
  return jsonb_build_object('status','denied');
 end if;
 select a.plan_id into plan from public.bd_commercial_accounts a where a.id=p_account and a.active and a.billing_status='paid'
  and a.provider_environment='production' and a.verified_at between now()-interval '48 hours' and now() and a.coverage_until>now() for update;
 if not found or plan='profissional' then return jsonb_build_object('status','denied');end if;
 select c.seats into capacity from public.bd_commercial_plan_capacity(plan) c;
 if p_action='redeem' then
  select * into invite from bd_commercial_private.team_invites where id=invite.id for update;
  if invite.used_at is not null or invite.revoked_at is not null or invite.expires_at<=now() then return jsonb_build_object('status','denied');end if;
  if invite.role='portal' and not exists(select 1 from bd_commercial_private.projects where account_id=p_account and id=invite.project_id and not archived) then return jsonb_build_object('status','denied');end if;
  select * into member_row from public.bd_commercial_account_members where account_id=p_account and user_id=actor;
  if found then
   -- Never grant a different role through a code; an existing active portal member can get another project.
   if not member_row.active or not member_row.portal_only or invite.role<>'portal' then return jsonb_build_object('status','conflict');end if;
  else
   if (select count(*) from public.bd_commercial_account_members where account_id=p_account and active)>=capacity then return jsonb_build_object('status','limit');end if;
   insert into public.bd_commercial_account_members(account_id,user_id,role,active,portal_only) values(p_account,actor,case when invite.role='portal' then 'viewer' else invite.role end,true,invite.role='portal');
  end if;
  if invite.role='portal' then insert into bd_commercial_private.portal_grants values(p_account,invite.project_id,actor) on conflict do nothing;end if;
  update bd_commercial_private.team_invites set used_at=now() where id=invite.id;
  return jsonb_build_object('status','redeemed');
 end if;
 select role into role_value from public.bd_commercial_account_members where account_id=p_account and user_id=actor and active and not portal_only;
 if role_value not in ('owner','manager') or role_value is null then return jsonb_build_object('status','denied');end if;
 if p_action='list' then
  return jsonb_build_object('status','ok','members',coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'email',u.email,'role',case when m.portal_only then 'portal' else m.role end,'active',m.active) order by u.email)
   from public.bd_commercial_account_members m join auth.users u on u.id=m.user_id where m.account_id=p_account),'[]'::jsonb),
   'invites',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'email',i.email,'role',i.role,'expiresAt',i.expires_at) order by i.created_at desc) from bd_commercial_private.team_invites i where i.account_id=p_account and i.used_at is null and i.revoked_at is null and i.expires_at>now()),'[]'::jsonb));
 elsif p_action='invite' then
  if p_email is null or length(btrim(p_email))>254 or btrim(p_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or p_role is null or p_role not in ('manager','member','viewer','portal') or (p_role='manager' and role_value<>'owner') or ((p_role='portal')<>(p_project is not null)) then return jsonb_build_object('status','invalid');end if;
  if p_role='portal' and not exists(select 1 from bd_commercial_private.projects where account_id=p_account and id=p_project and not archived) then return jsonb_build_object('status','denied');end if;
  if (select count(*) from bd_commercial_private.team_invites where account_id=p_account and used_at is null and revoked_at is null and expires_at>now())>=capacity*2 then return jsonb_build_object('status','limit');end if;
  code:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
  insert into bd_commercial_private.team_invites(account_id,email,role,project_id,token_hash) values(p_account,lower(btrim(p_email)),p_role,p_project,sha256(convert_to(code,'UTF8')));
  return jsonb_build_object('status','invited','code',code);
 elsif p_action='revoke_invite' then
  update bd_commercial_private.team_invites set revoked_at=now() where account_id=p_account and id=p_subject and used_at is null and revoked_at is null and (role_value='owner' or role<>'manager');
  if found then return jsonb_build_object('status','revoked');end if;
 elsif p_action='deactivate' and p_subject<>actor then
  select role into target_role from public.bd_commercial_account_members where account_id=p_account and user_id=p_subject and active;
  if target_role is null or target_role='owner' or (target_role='manager' and role_value<>'owner') then return jsonb_build_object('status','denied');end if;
  update public.bd_commercial_account_members set active=false where account_id=p_account and user_id=p_subject;
  -- Pending invites cannot reactivate a revoked member.
  return jsonb_build_object('status','revoked');
 end if;
 return jsonb_build_object('status','denied');
end $$;

create function bd_commercial_private.portal_request(p_account uuid,p_action text,p_project uuid,p_doc uuid,p_title text,p_summary text,p_pdf text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); m public.bd_commercial_account_members%rowtype; plan text; pdf_bytes bytea; doc bd_commercial_private.portal_documents%rowtype;
begin
 if actor is null or p_action is null or exists(select 1 from public.bd_profiles where user_id=actor) or not exists(select 1 from public.bd_commercial_account_members where account_id=p_account and user_id=actor and active) then return jsonb_build_object('status','denied');end if;
 select a.plan_id into plan from public.bd_commercial_accounts a where a.id=p_account and a.active and a.billing_status='paid' and a.provider_environment='production' and a.verified_at between now()-interval '48 hours' and now() and a.coverage_until>now() for update;
 if not found or plan='profissional' then return jsonb_build_object('status','denied');end if;
 select * into m from public.bd_commercial_account_members where account_id=p_account and user_id=actor and active;
 if not found or (not m.portal_only and m.role not in ('owner','manager')) then return jsonb_build_object('status','denied');end if;
 if p_action='projects' then
  return jsonb_build_object('status','ok','projects',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title) order by p.title) from bd_commercial_private.projects p where p.account_id=p_account and not p.archived and (not m.portal_only or exists(select 1 from bd_commercial_private.portal_grants g where g.account_id=p_account and g.project_id=p.id and g.user_id=actor))),'[]'::jsonb));
 end if;
 if not exists(select 1 from bd_commercial_private.projects where account_id=p_account and id=p_project and not archived) or (m.portal_only and not exists(select 1 from bd_commercial_private.portal_grants where account_id=p_account and project_id=p_project and user_id=actor)) then return jsonb_build_object('status','denied');end if;
 if p_action='list' then
  return jsonb_build_object('status','ok','documents',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'summary',d.summary,'hasPdf',d.pdf is not null,'createdAt',d.created_at) order by d.created_at desc) from bd_commercial_private.portal_documents d where d.account_id=p_account and d.project_id=p_project and d.revoked_at is null),'[]'::jsonb));
 elsif p_action='download' then
  select * into doc from bd_commercial_private.portal_documents where account_id=p_account and project_id=p_project and id=p_doc and revoked_at is null;
  if found and doc.pdf is not null then return jsonb_build_object('status','ok','pdf',replace(encode(doc.pdf,'base64'),E'\n',''));end if;
 elsif not m.portal_only and p_action='publish' then
  if p_doc is null or p_title is null or length(btrim(p_title)) not between 1 and 160 or p_summary is null or length(p_summary)>3000 or (btrim(p_summary)='' and p_pdf is null) then return jsonb_build_object('status','invalid');end if;
  if p_pdf is not null then
   if length(p_pdf)>2796204 or p_pdf !~ '^[A-Za-z0-9+/]+={0,2}$' then return jsonb_build_object('status','invalid');end if;
   begin pdf_bytes:=decode(p_pdf,'base64');exception when others then return jsonb_build_object('status','invalid');end;
   if octet_length(pdf_bytes)>2097152 or substring(pdf_bytes from 1 for 5)<>convert_to('%PDF-','UTF8') then return jsonb_build_object('status','invalid');end if;
  end if;
  if (select count(*) from bd_commercial_private.portal_documents where account_id=p_account and project_id=p_project and revoked_at is null)>=100 then return jsonb_build_object('status','limit');end if;
  insert into bd_commercial_private.portal_documents(account_id,project_id,id,title,summary,pdf) values(p_account,p_project,p_doc,btrim(p_title),p_summary,pdf_bytes) on conflict do nothing;
  if found then return jsonb_build_object('status','published');end if;
  select * into doc from bd_commercial_private.portal_documents where account_id=p_account and project_id=p_project and id=p_doc;
  if doc.revoked_at is null and doc.title=btrim(p_title) and doc.summary=p_summary and doc.pdf is not distinct from pdf_bytes then return jsonb_build_object('status','published');end if;
  return jsonb_build_object('status','conflict');
 elsif not m.portal_only and p_action='revoke' then
  update bd_commercial_private.portal_documents set revoked_at=now() where account_id=p_account and project_id=p_project and id=p_doc and revoked_at is null;
  if found then return jsonb_build_object('status','revoked');end if;
 end if;
 return jsonb_build_object('status','denied');
end $$;
revoke all on function bd_commercial_private.team_request(uuid,text,text,text,uuid,uuid,text),bd_commercial_private.portal_request(uuid,text,uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function bd_commercial_private.team_request(uuid,text,text,text,uuid,uuid,text),bd_commercial_private.portal_request(uuid,text,uuid,uuid,text,text,text) to authenticated;
create function public.bd_commercial_team_request(p_action text,p_account uuid default null,p_email text default null,p_role text default null,p_project uuid default null,p_subject uuid default null,p_code text default null)
returns jsonb language sql security invoker set search_path='' as $$select bd_commercial_private.team_request(p_account,p_action,p_email,p_role,p_project,p_subject,p_code)$$;
create function public.bd_commercial_portal_request(p_account uuid,p_action text,p_project uuid default null,p_doc uuid default null,p_title text default null,p_summary text default null,p_pdf text default null)
returns jsonb language sql security invoker set search_path='' as $$select bd_commercial_private.portal_request(p_account,p_action,p_project,p_doc,p_title,p_summary,p_pdf)$$;
revoke all on function public.bd_commercial_team_request(text,uuid,text,text,uuid,uuid,text),public.bd_commercial_portal_request(uuid,text,uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.bd_commercial_team_request(text,uuid,text,text,uuid,uuid,text),public.bd_commercial_portal_request(uuid,text,uuid,uuid,text,text,text) to authenticated;
commit;
