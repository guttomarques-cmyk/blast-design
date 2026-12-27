-- Pending migration: validate in an isolated database before coordinated deployment.
-- No rows, reservations, constraints, indexes, existing business modules or secrets are changed.
begin;
-- Table-level and column-level permissions are independent in PostgreSQL.
revoke insert, update, delete, truncate on public.bd_commercial_sandbox_checkouts from public, anon, authenticated;
revoke insert (id,owner_id,plan_id,period,amount_cents,state,checkout_id,checkout_link,proof,created_at,expires_at),
       update (id,owner_id,plan_id,period,amount_cents,state,checkout_id,checkout_link,proof,created_at,expires_at)
       on public.bd_commercial_sandbox_checkouts from public, anon, authenticated;
drop policy if exists bd_sandbox_checkout_self_create on public.bd_commercial_sandbox_checkouts;
drop policy if exists bd_sandbox_checkout_self_update on public.bd_commercial_sandbox_checkouts;
-- Existing owner-bound SELECT policy and RLS remain untouched.
grant select on public.bd_commercial_sandbox_checkouts to service_role;
grant insert (id,owner_id,plan_id,period,amount_cents) on public.bd_commercial_sandbox_checkouts to service_role;
grant update (state,checkout_id,checkout_link,proof) on public.bd_commercial_sandbox_checkouts to service_role;
-- Abort the entire migration if any effective client write grant survives or
-- if the existing isolation / unique-reservation guard is not in force.
do $$
declare
  client_role text;
  col text;
begin
  foreach client_role in array array['anon','authenticated'] loop
    foreach col in array array['id','owner_id','plan_id','period','amount_cents','state','checkout_id','checkout_link','proof','created_at','expires_at'] loop
      if has_column_privilege(client_role,'public.bd_commercial_sandbox_checkouts',col,'INSERT')
         or has_column_privilege(client_role,'public.bd_commercial_sandbox_checkouts',col,'UPDATE') then
        raise exception 'Direct client write permission survived';
      end if;
    end loop;
    if has_table_privilege(client_role,'public.bd_commercial_sandbox_checkouts','DELETE')
       or has_table_privilege(client_role,'public.bd_commercial_sandbox_checkouts','TRUNCATE') then
      raise exception 'Direct client delete permission survived';
    end if;
  end loop;
  if not has_table_privilege('authenticated','public.bd_commercial_sandbox_checkouts','SELECT') then
    raise exception 'Owner history read permission missing';
  end if;
  if not exists (select 1 from pg_class where oid='public.bd_commercial_sandbox_checkouts'::regclass and relrowsecurity)
     or not exists (select 1 from pg_index i join pg_class ix on ix.oid=i.indexrelid where i.indrelid='public.bd_commercial_sandbox_checkouts'::regclass and ix.relname='bd_sandbox_checkout_one_open_idx' and i.indisunique and i.indisvalid)
     or not exists (select 1 from pg_policies where schemaname='public' and tablename='bd_commercial_sandbox_checkouts' and policyname='bd_sandbox_checkout_self_read') then
    raise exception 'Existing isolation or reservation guard missing';
  end if;
end $$;
commit;
