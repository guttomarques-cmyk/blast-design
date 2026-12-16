-- BLAST DESIGN | Convites seguros para equipes de organizações
-- Convites são criados por administradores e aceitos somente pela conta
-- autenticada cujo e-mail corresponde ao destinatário.

create table if not exists public.bd_organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.bd_organizations(id) on delete cascade,
  email text not null check (position('@' in email) > 1),
  role text not null default 'technician'
    check (role in ('admin','engineer','supervisor','technician','viewer')),
  token uuid not null unique default gen_random_uuid(),
  status text not null default 'pending'
    check (status in ('pending','accepted','revoked','expired')),
  invited_by uuid not null references auth.users(id) on delete restrict,
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists bd_org_invites_org_status_idx
  on public.bd_organization_invitations(organization_id,status,created_at desc);
create index if not exists bd_org_invites_email_idx
  on public.bd_organization_invitations(lower(email),status);

alter table public.bd_organization_invitations enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='bd_organization_invitations'
      and policyname='bd_org_invites_select_admin'
  ) then
    create policy bd_org_invites_select_admin
      on public.bd_organization_invitations
      for select to authenticated
      using (public.bd_is_organization_admin(organization_id));
  end if;
end
$$;

revoke all on public.bd_organization_invitations from anon, authenticated;
grant select on public.bd_organization_invitations to authenticated;

create or replace function public.bd_create_organization_invitation(
  p_organization_id uuid,
  p_email text,
  p_role text default 'technician'
)
returns table(invitation_token uuid, invitation_expires_at timestamptz)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_email text := lower(trim(p_email));
  v_token uuid;
  v_expires timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária.';
  end if;
  if not public.bd_is_organization_admin(p_organization_id) then
    raise exception 'Somente administradores da empresa podem convidar usuários.';
  end if;
  if v_email is null or length(v_email) < 5 or position('@' in v_email) < 2 then
    raise exception 'Informe um e-mail válido.';
  end if;
  if p_role not in ('admin','engineer','supervisor','technician','viewer') then
    raise exception 'Função inválida para convite.';
  end if;

  update public.bd_organization_invitations
     set status='revoked'
   where organization_id=p_organization_id
     and lower(email)=v_email
     and status='pending';

  insert into public.bd_organization_invitations
    (organization_id,email,role,invited_by)
  values
    (p_organization_id,v_email,p_role,auth.uid())
  returning token,expires_at into v_token,v_expires;

  return query select v_token,v_expires;
end;
$$;

create or replace function public.bd_accept_organization_invitation(p_token uuid)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_invite public.bd_organization_invitations%rowtype;
  v_email text;
  v_email_confirmed_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta antes de aceitar o convite.';
  end if;
  select lower(u.email),u.email_confirmed_at
    into v_email,v_email_confirmed_at
    from auth.users u
   where u.id=auth.uid();
  if v_email is null or v_email = '' then
    raise exception 'Não foi possível confirmar o e-mail da conta.';
  end if;
  if v_email_confirmed_at is null then
    raise exception 'Confirme seu endereço de e-mail antes de aceitar o convite.';
  end if;

  select * into v_invite
    from public.bd_organization_invitations
   where token=p_token
   for update;

  if not found then
    raise exception 'Convite não encontrado ou inválido.';
  end if;
  if v_invite.status <> 'pending' then
    raise exception 'Este convite não está mais disponível.';
  end if;
  if v_invite.expires_at <= now() then
    update public.bd_organization_invitations set status='expired' where id=v_invite.id;
    return null;
  end if;
  if lower(v_invite.email) <> v_email then
    raise exception 'O convite foi enviado para outro endereço de e-mail.';
  end if;

  insert into public.bd_organization_members
    (organization_id,user_id,role,status)
  values
    (v_invite.organization_id,auth.uid(),v_invite.role,'active')
  on conflict (organization_id,user_id)
  do update set role=excluded.role,status='active';

  update public.bd_organization_invitations
     set status='accepted',accepted_at=now()
   where id=v_invite.id;

  return v_invite.organization_id;
end;
$$;

revoke all on function public.bd_create_organization_invitation(uuid,text,text) from public;
revoke all on function public.bd_accept_organization_invitation(uuid) from public;
grant execute on function public.bd_create_organization_invitation(uuid,text,text) to authenticated;
grant execute on function public.bd_accept_organization_invitation(uuid) to authenticated;
