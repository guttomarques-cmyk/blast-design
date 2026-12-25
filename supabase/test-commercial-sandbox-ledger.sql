-- Run on a disposable Postgres database ONLY, not the BLAST DESIGN project.
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
insert into auth.users values ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222'),('33333333-3333-4333-8333-333333333333');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function public.bd_is_admin() returns boolean language sql stable as $$ select auth.uid() in ('11111111-1111-4111-8111-111111111111'::uuid,'22222222-2222-4222-8222-222222222222'::uuid) $$;
grant usage on schema auth to authenticated, anon, service_role;
\ir commercial-sandbox-checkouts.sql
-- Two pre-existing open reservations survive the permission migration.
insert into public.bd_commercial_sandbox_checkouts(id,owner_id,plan_id,period,amount_cents) values
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','profissional','monthly',19990),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','empresarial','annual',815898);
\ir commercial-sandbox-ledger-hardening.sql
do $$ begin
 if (select count(*) from public.bd_commercial_sandbox_checkouts where state='creating')<>2 then raise exception 'existing reservations changed';end if;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$ begin
 if (select count(*) from public.bd_commercial_sandbox_checkouts)<>1 then raise exception 'owner isolation failed';end if;
 if exists(select 1 from public.bd_commercial_sandbox_checkouts where owner_id='22222222-2222-4222-8222-222222222222') then raise exception 'foreign owner visible';end if;
 begin
  update public.bd_commercial_sandbox_checkouts set state='expired' where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  raise exception 'direct update permitted';
 exception when insufficient_privilege then null;end;
 begin
  insert into public.bd_commercial_sandbox_checkouts(id,owner_id,plan_id,period,amount_cents) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','profissional','monthly',19990);
  raise exception 'direct insert permitted';
 exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',false);
do $$ begin
 if (select count(*) from public.bd_commercial_sandbox_checkouts)<>1 or exists(select 1 from public.bd_commercial_sandbox_checkouts where owner_id='11111111-1111-4111-8111-111111111111') then raise exception 'second owner isolation failed';end if;
end $$;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
do $$ begin
 if exists(select 1 from public.bd_commercial_sandbox_checkouts) then raise exception 'non-admin sees ledger';end if;
end $$;
reset role;
set role service_role;
do $$ begin
 begin
  insert into public.bd_commercial_sandbox_checkouts(id,owner_id,plan_id,period,amount_cents) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','profissional','monthly',19990);
  raise exception 'duplicate open reservation permitted';
 exception when unique_violation then null;end;
 update public.bd_commercial_sandbox_checkouts set state='unknown' where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and owner_id='11111111-1111-4111-8111-111111111111' and state='creating';
 if (select state from public.bd_commercial_sandbox_checkouts where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')<>'unknown' then raise exception 'service transition failed';end if;
 if (select state from public.bd_commercial_sandbox_checkouts where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')<>'creating' then raise exception 'unrelated reservation changed';end if;
end $$;
reset role;
select 'ledger hardening: all synthetic database checks passed' as result;
