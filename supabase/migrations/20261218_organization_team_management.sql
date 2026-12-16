-- BLAST DESIGN | Gestão segura de membros e revogação de convites
-- Operações administrativas são executadas por RPC para manter regras no banco.

create or replace function public.bd_revoke_organization_invitation(p_invitation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_org uuid;
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária.';
  end if;
  select organization_id into v_org
    from public.bd_organization_invitations
   where id=p_invitation_id and status='pending'
   for update;
  if not found then
    return false;
  end if;
  if not public.bd_is_organization_admin(v_org) then
    raise exception 'Somente administradores da empresa podem cancelar convites.';
  end if;
  update public.bd_organization_invitations
     set status='revoked'
   where id=p_invitation_id and status='pending';
  return found;
end;
$$;

create or replace function public.bd_remove_organization_member(
  p_organization_id uuid,
  p_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_actor_role text;
  v_target_role text;
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária.';
  end if;
  select role into v_actor_role
    from public.bd_organization_members
   where organization_id=p_organization_id
     and user_id=auth.uid() and status='active';
  if v_actor_role is null or v_actor_role not in ('owner','admin') then
    raise exception 'Somente proprietários e administradores podem gerenciar membros.';
  end if;
  if p_user_id=auth.uid() then
    raise exception 'Não é permitido remover sua própria conta por esta tela.';
  end if;
  select role into v_target_role
    from public.bd_organization_members
   where organization_id=p_organization_id
     and user_id=p_user_id and status='active'
   for update;
  if v_target_role is null then
    return false;
  end if;
  if v_target_role='owner' then
    raise exception 'O proprietário não pode ser removido. Transfira a propriedade primeiro.';
  end if;
  if v_target_role='admin' and v_actor_role<>'owner' then
    raise exception 'Somente o proprietário pode remover outro administrador.';
  end if;
  update public.bd_organization_members
     set status='disabled'
   where organization_id=p_organization_id and user_id=p_user_id;
  return found;
end;
$$;

revoke all on function public.bd_revoke_organization_invitation(uuid) from public;
revoke all on function public.bd_remove_organization_member(uuid,uuid) from public;
grant execute on function public.bd_revoke_organization_invitation(uuid) to authenticated;
grant execute on function public.bd_remove_organization_member(uuid,uuid) to authenticated;
