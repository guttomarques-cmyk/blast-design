-- BLAST DESIGN | Contas temporárias de visitante
-- Extensão aditiva do perfil; não altera políticas RLS existentes.
begin;

alter table public.bd_profiles
  add column if not exists expires_at timestamptz;

alter table public.bd_profiles
  drop constraint if exists bd_profiles_role_check,
  drop constraint if exists bd_profiles_check;

alter table public.bd_profiles
  add constraint bd_profiles_role_check
    check (role in ('admin','client','visitor')),
  add constraint bd_profiles_role_company_check
    check (
      (role='admin' and company_id is null) or
      (role='client' and company_id is not null) or
      (role='visitor' and company_id is null)
    ),
  add constraint bd_profiles_visitor_expiry_check
    check (role <> 'visitor' or expires_at is not null);

create index if not exists bd_profiles_visitor_expiry_idx
  on public.bd_profiles(expires_at)
  where role='visitor';

commit;
