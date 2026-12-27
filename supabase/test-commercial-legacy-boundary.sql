-- Disposable fixture: mimic the audited legacy owner policies, not real data.
\set ON_ERROR_STOP on
create or replace function public.bd_is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.bd_profiles p where p.user_id=auth.uid() and p.active and p.role='admin');
$$;
revoke all on function public.bd_is_admin() from public,anon,authenticated;
grant execute on function public.bd_is_admin() to authenticated;
create table public.bd_croqui_documents(owner_id uuid not null,id uuid primary key,metadata text);
create table public.bd_engineering_library(owner_id uuid not null,id uuid primary key,metadata text);
alter table public.bd_croqui_documents enable row level security;
alter table public.bd_engineering_library enable row level security;
revoke all on public.bd_croqui_documents,public.bd_engineering_library from public,anon,authenticated;
grant select,insert,update,delete on public.bd_croqui_documents,public.bd_engineering_library to authenticated;
create policy fixture_owner on public.bd_croqui_documents for all to authenticated using(auth.uid()=owner_id) with check(auth.uid()=owner_id);
create policy fixture_owner on public.bd_engineering_library for all to authenticated using(auth.uid()=owner_id) with check(auth.uid()=owner_id);
insert into public.bd_croqui_documents values('11111111-1111-4111-8111-111111111111',md5('legacy-doc')::uuid,'admin data');
insert into public.bd_engineering_library values('11111111-1111-4111-8111-111111111111',md5('legacy-lib')::uuid,'admin data');
insert into public.bd_engineering_library values('33333333-3333-4333-8333-333333333333',md5('old-other-lib')::uuid,'old personal data');
\ir commercial-legacy-boundary.sql
begin;
set local role authenticated;
do $$ begin
 perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
 if (select count(*) from public.bd_croqui_documents)<>1 or (select count(*) from public.bd_engineering_library)<>1 then raise exception 'legacy admin data lost or other user exposed';end if;
 insert into public.bd_croqui_documents values('11111111-1111-4111-8111-111111111111',md5('admin-new-doc')::uuid,'new');
 update public.bd_engineering_library set metadata='updated' where id=md5('legacy-lib')::uuid;
 if not found then raise exception 'legacy admin update blocked';end if;
 perform set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
 if (select count(*) from public.bd_engineering_library)<>0 or (select count(*) from public.bd_croqui_documents)<>0 then raise exception 'non-admin legacy read';end if;
 begin insert into public.bd_croqui_documents values('33333333-3333-4333-8333-333333333333',md5('outside-doc')::uuid,'unauthorized');
 raise exception 'non-admin write permitted';exception when insufficient_privilege then null;end;
 begin insert into public.bd_engineering_library values('33333333-3333-4333-8333-333333333333',md5('outside-lib')::uuid,'unauthorized');
 raise exception 'non-admin write permitted';exception when insufficient_privilege then null;end;
 update public.bd_engineering_library set metadata='wrong' where id=md5('old-other-lib')::uuid;
 if found then raise exception 'non-admin update permitted';end if;
 delete from public.bd_engineering_library where id=md5('old-other-lib')::uuid;
 if found then raise exception 'non-admin delete permitted';end if;
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 begin insert into public.bd_engineering_library values('22222222-2222-4222-8222-222222222222',md5('inactive-lib')::uuid,'unauthorized');
 raise exception 'disabled legacy profile admitted';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
