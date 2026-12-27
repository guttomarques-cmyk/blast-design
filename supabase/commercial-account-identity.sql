-- Commercial account identity (staging/fixture only until production review).
-- Independent from operational roles and from every sandbox billing table.
-- No legacy profile grants or data policies are changed by this migration.
begin;
create table public.bd_commercial_accounts (
 id uuid primary key,
 plan_id text not null check(plan_id in ('profissional','empresarial','corporativo')),
 active boolean not null default false,
 billing_status text not null default 'pending'
   check(billing_status in ('pending','paid','past_due','canceled','refunded','suspended')),
 provider_environment text check(provider_environment='production'),
 verified_at timestamptz,
 coverage_until timestamptz,
 constraint bd_commercial_verified_paid check(billing_status <> 'paid' or
   (provider_environment='production' and provider_environment is not null
    and verified_at is not null and coverage_until is not null))
);
create table public.bd_commercial_account_members (
 account_id uuid not null references public.bd_commercial_accounts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null check(role in ('owner','manager','member','viewer')),
 active boolean not null default false,
 primary key(account_id,user_id)
);
create index bd_commercial_account_members_user_idx on public.bd_commercial_account_members(user_id);
alter table public.bd_commercial_accounts enable row level security;
alter table public.bd_commercial_account_members enable row level security;
revoke all on public.bd_commercial_accounts,public.bd_commercial_account_members from public, anon, authenticated;
grant select,insert,update,delete on public.bd_commercial_accounts,public.bd_commercial_account_members to service_role;

-- Never accept a user ID, tenant ID, role or payment status from the browser.
-- Account membership is explicit; legacy profile space is not inherited.
create function public.bd_commercial_my_account_status()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 result jsonb;
begin
 if actor is null then
  return jsonb_build_object('status','unauthorized','memberships','[]'::jsonb,'operationalAccessGranted',false);
 end if;
 -- A disabled profile is still a legacy profile; the UI must not bypass it.
 if exists (select 1 from public.bd_profiles where user_id=actor) then
  return jsonb_build_object('status','existing_profile','memberships','[]'::jsonb,'operationalAccessGranted',false);
 end if;
 select coalesce(jsonb_agg(
   jsonb_build_object('accountId',a.id,'planId',a.plan_id,'role',m.role,
      'billingState',case when not a.active then 'suspended'
       when a.billing_status='paid' and coalesce(a.provider_environment='production'
        and a.verified_at>=now()-interval '48 hours' and a.verified_at<=now()
        and a.coverage_until>now(),false) then 'verified'
       when a.billing_status='paid' then 'review_required'
       else a.billing_status end)
    order by a.id),'[]'::jsonb)
 into result
 from public.bd_commercial_accounts a
 join public.bd_commercial_account_members m on m.account_id=a.id
 where m.user_id=actor and m.active;
 return jsonb_build_object('status',case when jsonb_array_length(result)>0 then 'account_only' else 'not_enrolled' end,
   'memberships',result,'operationalAccessGranted',false);
end;
$$;
revoke all on function public.bd_commercial_my_account_status() from public,anon,authenticated;
grant execute on function public.bd_commercial_my_account_status() to authenticated;
commit;
