-- BLAST DESIGN | Endurecimento de privilégios da estrutura multiempresa
-- A gestão de vínculos ocorre exclusivamente pelas funções SECURITY DEFINER
-- auditadas; clientes autenticados não alteram diretamente papéis ou proprietários.

revoke insert, update, delete on public.bd_organization_members from authenticated;
grant select on public.bd_organization_members to authenticated;

-- A edição direta da organização ainda não é oferecida pela interface.
-- Evita que um administrador altere owner_user_id ou outros campos sensíveis.
revoke update, delete on public.bd_organizations from authenticated;
grant select, insert on public.bd_organizations to authenticated;

-- Convites só podem ser lidos por administradores; criação, aceite e revogação
-- permanecem centralizados nas RPCs SECURITY DEFINER.
revoke insert, update, delete on public.bd_organization_invitations from authenticated;
grant select on public.bd_organization_invitations to authenticated;
