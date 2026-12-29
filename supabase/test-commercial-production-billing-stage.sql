\set ON_ERROR_STOP on
-- Run only against scratch PostgreSQL, never the official or Sandbox database.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to anon,authenticated,service_role;
grant execute on function auth.uid() to anon,authenticated,service_role;
create table public.bd_profiles(user_id uuid primary key references auth.users,active boolean,role text);
\ir deployments/20261227223140_commercial_account_project_foundation_dormant.sql
\ir commercial-production-billing-stage.sql
begin;
insert into auth.users(id,email_confirmed_at) values(md5('order-owner')::uuid,now()),(md5('other-owner')::uuid,now()),(md5('legacy')::uuid,now()),(md5('unconfirmed')::uuid,null);
insert into public.bd_profiles values(md5('legacy')::uuid,true,'admin');
set local role service_role;
do $$ declare a uuid:=md5('order-owner')::uuid;b uuid:=md5('other-owner')::uuid;x uuid:=md5('order-a')::uuid;y uuid:=md5('order-b')::uuid;c uuid:=md5('checkout')::uuid;
begin
 if public.bd_billing_reserve_order(x,a,'profissional','annual','fixture-v1')<>'reserved' then raise exception 'first reservation';end if;
 if public.bd_billing_reserve_order(x,a,'profissional','annual','fixture-v1')<>'existing' then raise exception 'idempotent reservation';end if;
 if public.bd_billing_reserve_order(x,b,'profissional','annual','fixture-v1')<>'conflict' then raise exception 'foreign reservation';end if;
 if public.bd_billing_reserve_order(y,a,'profissional','monthly','fixture-v1')<>'open_order' then raise exception 'duplicate open order';end if;
 if public.bd_billing_reserve_order(y,md5('legacy')::uuid,'profissional','monthly','fixture-v1')<>'denied' then raise exception 'legacy enrollment';end if;
 if public.bd_billing_reserve_order(y,md5('unconfirmed')::uuid,'profissional','monthly','fixture-v1')<>'denied' then raise exception 'unconfirmed enrollment';end if;
 if public.bd_billing_record_checkout(x,b,c)<>'denied' then raise exception 'cross-owner checkout';end if;
 if public.bd_billing_record_checkout(x,a,null)<>'unknown' then raise exception 'unknown checkout';end if;
 if public.bd_billing_reserve_order(y,a,'profissional','monthly','fixture-v1')<>'open_order' then raise exception 'uncertain checkout retry';end if;
 if public.bd_billing_record_checkout(x,a,c)<>'ready' or public.bd_billing_record_checkout(x,a,c)<>'existing' then raise exception 'verified checkout result';end if;
 if public.bd_billing_reserve_order(y,b,'empresarial','monthly','fixture-v1')<>'reserved' or public.bd_billing_record_checkout(y,b,c)<>'conflict' then raise exception 'duplicate provider ID';end if;
 if public.bd_billing_receive_event('evt_test','payment','pay_fixture','PAYMENT_RECEIVED')<>'received' then raise exception 'event receipt';end if;
 if public.bd_billing_receive_event('evt_test','payment','pay_fixture','PAYMENT_RECEIVED')<>'duplicate' then raise exception 'event duplicate';end if;
 if public.bd_billing_receive_event('evt_test','payment','pay_other','PAYMENT_RECEIVED')<>'conflict' then raise exception 'event conflict';end if;
 if public.bd_billing_receive_event('evt_bad','subscription','pay_fixture','PAYMENT_RECEIVED')<>'invalid' then raise exception 'event shape';end if;
 begin perform * from bd_commercial_private.billing_orders;raise exception 'direct service table exposed';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role authenticated;
do $$ begin
 begin perform public.bd_billing_reserve_order(md5('fake')::uuid,md5('order-owner')::uuid,'profissional','monthly','fixture-v1');raise exception 'authenticated reserve exposed';exception when insufficient_privilege then null;end;
 begin perform public.bd_billing_receive_event('evt_fake','payment','pay_fixture','PAYMENT_RECEIVED');raise exception 'authenticated event exposed';exception when insufficient_privilege then null;end;
 begin perform * from bd_commercial_private.billing_event_inbox;raise exception 'authenticated inbox exposed';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role anon;
do $$ begin
 begin perform public.bd_billing_record_checkout(md5('order-a')::uuid,md5('order-owner')::uuid,md5('checkout')::uuid);raise exception 'anonymous checkout exposed';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$ begin
 if (select count(*) from bd_commercial_private.billing_orders)<>2 or (select count(*) from bd_commercial_private.billing_event_inbox)<>1 then raise exception 'dedup counts';end if;
 if (select amount_cents from bd_commercial_private.billing_orders where id=md5('order-a')::uuid)<>203898 then raise exception 'incorrect annual price';end if;
 if exists(select 1 from public.bd_commercial_accounts) or exists(select 1 from public.bd_commercial_account_members) then raise exception 'financial stage granted access';end if;
end $$;
rollback;
