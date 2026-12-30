-- Administrative requests exist at account scope prior to project creation.
-- Existing project-scoped records remain untouched.
begin;
set local lock_timeout='5s';
create table bd_commercial_private.service_requests (
 account_id uuid not null references public.bd_commercial_accounts(id) on delete cascade,
 id uuid not null,
 payload jsonb not null check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=65536 and payload->>'_projectId' is null and payload->>'_id' is not distinct from id::text),
 revision integer not null default 1 check(revision>0),
 archived boolean not null default false,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(account_id,id)
);
alter table bd_commercial_private.service_requests enable row level security;
revoke all on table bd_commercial_private.service_requests from public,anon,authenticated,service_role;
create index service_requests_account_active_idx on bd_commercial_private.service_requests(account_id,id) where not archived;

create function bd_commercial_private.service_request(p_account uuid,p_action text,p_record uuid,p_payload jsonb,p_revision integer,p_after uuid,p_limit integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); member_role text; active_account boolean; verified boolean;
 writable boolean; manageable boolean; item bd_commercial_private.service_requests%rowtype;
 rows_json jsonb; next_cursor uuid; result jsonb;
begin
 if actor is null or p_account is null or p_action is null or p_action not in ('list','get','create','update','archive') then return jsonb_build_object('status','invalid');end if;
 -- Identical account boundary to the established commercial module RPC.
 if exists(select 1 from public.bd_profiles where user_id=actor)
 or not exists(select 1 from public.bd_commercial_account_members where account_id=p_account and user_id=actor and active and not portal_only) then
  return jsonb_build_object('status','denied');
 end if;
 select a.active,coalesce(a.billing_status='paid' and a.provider_environment='production' and a.verified_at>=now()-interval '48 hours' and a.verified_at<=now() and a.coverage_until>now(),false)
 into active_account,verified from public.bd_commercial_accounts a where a.id=p_account for update;
 if not found or not active_account or not verified then return jsonb_build_object('status','denied');end if;
 select role into member_role from public.bd_commercial_account_members where account_id=p_account and user_id=actor and active and not portal_only;
 if member_role is null or member_role not in ('owner','manager','member','viewer') then return jsonb_build_object('status','denied');end if;
 writable:=member_role in ('owner','manager','member');
 manageable:=member_role in ('owner','manager');
 if p_action='list' then
  if p_record is not null or p_payload is not null or p_revision is not null or p_limit is null or p_limit not between 1 and 20 then return jsonb_build_object('status','invalid');end if;
  with fetched as (
   select r.id,r.payload,r.revision,r.created_at from bd_commercial_private.service_requests r
    where r.account_id=p_account and not r.archived and (p_after is null or r.id>p_after) order by r.id limit p_limit+1
  ), page as (select * from fetched order by id limit p_limit)
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'payload',payload,'revision',revision,'createdAt',created_at) order by id),'[]'::jsonb),
   case when (select count(*) from fetched)>p_limit then (array_agg(id order by id desc))[1] else null end into rows_json,next_cursor from page;
  return jsonb_build_object('status','ok','records',rows_json,'nextCursor',next_cursor,'canWrite',writable,'canArchive',manageable);
 end if;
 if p_record is null or p_after is not null then return jsonb_build_object('status','invalid');end if;
 if p_action='get' then
  if p_payload is not null or p_revision is not null then return jsonb_build_object('status','invalid');end if;
  select * into item from bd_commercial_private.service_requests r where r.account_id=p_account and r.id=p_record and not r.archived;
  if not found then return jsonb_build_object('status','denied');end if;
  return jsonb_build_object('status','ok','record',jsonb_build_object('id',item.id,'payload',item.payload,'revision',item.revision,'createdAt',item.created_at));
 end if;
 if not writable or (p_action='archive' and not manageable) then return jsonb_build_object('status','denied');end if;
 if p_action in ('create','update') then
  if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>65536 or p_payload->>'_projectId' is not null or p_payload->>'_id' is distinct from p_record::text or coalesce(length(trim(p_payload->>'cliente')),0)=0 then return jsonb_build_object('status','invalid');end if;
 end if;
 if (p_action='create' and p_revision is not null) or (p_action<>'create' and (p_revision is null or p_revision<1)) or (p_action='archive' and p_payload is not null) then return jsonb_build_object('status','invalid');end if;
 select * into item from bd_commercial_private.service_requests r where r.account_id=p_account and r.id=p_record for update;
 if p_action='create' then
  if found then
   if item.archived or item.payload<>p_payload then return jsonb_build_object('status','conflict');end if;
   result:=jsonb_build_object('status','existing');
  else
   insert into bd_commercial_private.service_requests(account_id,id,payload,created_by)
    values(p_account,p_record,p_payload,actor) on conflict do nothing returning * into item;
   if not found then return jsonb_build_object('status','conflict');end if;
   result:=jsonb_build_object('status','created');
  end if;
 else
  if not found or item.archived then return jsonb_build_object('status','denied');end if;
  if item.revision<>p_revision then return jsonb_build_object('status','conflict');end if;
  if p_action='update' then
   update bd_commercial_private.service_requests set payload=p_payload,revision=revision+1,updated_at=clock_timestamp()
    where account_id=p_account and id=p_record returning * into item;
   result:=jsonb_build_object('status','updated');
  else
   update bd_commercial_private.service_requests set archived=true,revision=revision+1,updated_at=clock_timestamp()
    where account_id=p_account and id=p_record returning * into item;
   result:=jsonb_build_object('status','archived');
  end if;
 end if;
 return result||jsonb_build_object('record',jsonb_build_object('id',item.id,'payload',item.payload,'revision',item.revision,'createdAt',item.created_at));
end $$;
revoke all on function bd_commercial_private.service_request(uuid,text,uuid,jsonb,integer,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function bd_commercial_private.service_request(uuid,text,uuid,jsonb,integer,uuid,integer) to authenticated;
create function public.bd_commercial_service_request(p_account uuid,p_action text,p_record uuid default null,p_payload jsonb default null,p_revision integer default null,p_after uuid default null,p_limit integer default 10)
returns jsonb language sql security invoker set search_path='' as $$select bd_commercial_private.service_request(p_account,p_action,p_record,p_payload,p_revision,p_after,p_limit)$$;
revoke all on function public.bd_commercial_service_request(uuid,text,uuid,jsonb,integer,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.bd_commercial_service_request(uuid,text,uuid,jsonb,integer,uuid,integer) to authenticated;
commit;
