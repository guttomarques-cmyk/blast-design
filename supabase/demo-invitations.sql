-- BLAST DESIGN — convites temporários de demonstração
-- Migração aditiva: cria apenas a tabela e RPCs próprios do recurso.
-- Não altera tabelas nem políticas RLS existentes do Portal do Cliente.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.bd_demo_invites (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  duration_minutes smallint not null check (duration_minutes in (10,15,30)),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  first_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz
);

alter table public.bd_demo_invites enable row level security;
revoke all on public.bd_demo_invites from anon, authenticated;

create or replace function public.bd_create_demo_invite(p_duration_minutes integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
  v_id uuid;
begin
  if not public.bd_is_admin() then
    raise exception 'Apenas administradores podem criar convites.';
  end if;
  if p_duration_minutes not in (10,15,30) then
    raise exception 'Duração inválida.';
  end if;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.bd_demo_invites(token_hash,duration_minutes,created_by)
  values (encode(extensions.digest(v_token,'sha256'),'hex'),p_duration_minutes,(select auth.uid()))
  returning id into v_id;
  return jsonb_build_object('id',v_id,'token',v_token,'duration_minutes',p_duration_minutes);
end;
$$;

create or replace function public.bd_redeem_demo_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.bd_demo_invites%rowtype;
begin
  if p_token is null or length(p_token) <> 48 then
    return jsonb_build_object('valid',false);
  end if;
  update public.bd_demo_invites
     set first_used_at = coalesce(first_used_at,now()),
         expires_at = coalesce(expires_at,now() + (duration_minutes * interval '1 minute'))
   where token_hash = encode(extensions.digest(p_token,'sha256'),'hex')
     and revoked_at is null
     and (expires_at is null or expires_at > now())
  returning * into v_row;
  if not found then return jsonb_build_object('valid',false); end if;
  return jsonb_build_object('valid',true,'expires_at',v_row.expires_at,'duration_minutes',v_row.duration_minutes);
end;
$$;

create or replace function public.bd_check_demo_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_row public.bd_demo_invites%rowtype;
begin
  if p_token is null or length(p_token) <> 48 then return jsonb_build_object('valid',false); end if;
  select * into v_row from public.bd_demo_invites
   where token_hash=encode(extensions.digest(p_token,'sha256'),'hex')
     and revoked_at is null and expires_at is not null and expires_at > now();
  if not found then return jsonb_build_object('valid',false); end if;
  return jsonb_build_object('valid',true,'expires_at',v_row.expires_at,'duration_minutes',v_row.duration_minutes);
end;
$$;

create or replace function public.bd_list_demo_invites()
returns table(id uuid,duration_minutes smallint,created_at timestamptz,first_used_at timestamptz,expires_at timestamptz,revoked_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.bd_is_admin() then raise exception 'Apenas administradores podem consultar convites.'; end if;
  return query select i.id,i.duration_minutes,i.created_at,i.first_used_at,i.expires_at,i.revoked_at
    from public.bd_demo_invites i order by i.created_at desc limit 30;
end;
$$;

create or replace function public.bd_revoke_demo_invite(p_invite_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.bd_is_admin() then raise exception 'Apenas administradores podem cancelar convites.'; end if;
  update public.bd_demo_invites set revoked_at=now()
   where id=p_invite_id and revoked_at is null;
  return found;
end;
$$;

revoke all on function public.bd_create_demo_invite(integer) from public;
revoke all on function public.bd_redeem_demo_invite(text) from public;
revoke all on function public.bd_check_demo_invite(text) from public;
revoke all on function public.bd_list_demo_invites() from public;
revoke all on function public.bd_revoke_demo_invite(uuid) from public;
grant execute on function public.bd_create_demo_invite(integer) to authenticated;
grant execute on function public.bd_list_demo_invites() to authenticated;
grant execute on function public.bd_revoke_demo_invite(uuid) to authenticated;
grant execute on function public.bd_redeem_demo_invite(text) to anon, authenticated;
grant execute on function public.bd_check_demo_invite(text) to anon, authenticated;
