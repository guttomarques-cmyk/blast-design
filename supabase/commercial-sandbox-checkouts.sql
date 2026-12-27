-- Homologação isolada: nenhum registro desta tabela libera acesso ao aplicativo.
-- Não altera tabelas operacionais, perfis, projetos, portal nem assinantes reais.
begin;
create table public.bd_commercial_sandbox_checkouts (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null check (plan_id in ('profissional','empresarial','corporativo')),
  period text not null check (period in ('monthly','annual')),
  amount_cents integer not null,
  state text not null default 'creating' check (state in ('creating','ready','rejected','unknown','expired')),
  checkout_id uuid unique,
  checkout_link text,
  proof text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '65 minutes'),
  constraint bd_sandbox_checkout_quote_check check (
    amount_cents = case plan_id
      when 'profissional' then case period when 'monthly' then 19990 else 203898 end
      when 'empresarial' then case period when 'monthly' then 79990 else 815898 end
      when 'corporativo' then case period when 'monthly' then 249990 else 2549898 end
    end
  ),
  constraint bd_sandbox_checkout_ready_check check (state <> 'ready' or
    (checkout_id is not null and checkout_link is not null and proof is not null)),
  constraint bd_sandbox_checkout_link_check check (
    checkout_link is null or (length(checkout_link) <= 300 and checkout_link like 'https://sandbox.asaas.com/checkoutSession/show%')
  ),
  constraint bd_sandbox_checkout_proof_check check (proof is null or proof ~ '^[0-9a-f]{64}$')
);
comment on table public.bd_commercial_sandbox_checkouts is 'Tentativas privadas de homologação; nunca constituem confirmação financeira ou autorização de acesso.';
create index bd_sandbox_checkout_owner_history_idx on public.bd_commercial_sandbox_checkouts (owner_id, created_at desc);
create unique index bd_sandbox_checkout_one_open_idx on public.bd_commercial_sandbox_checkouts (owner_id)
  where state in ('creating','ready','unknown');
alter table public.bd_commercial_sandbox_checkouts enable row level security;
revoke all on public.bd_commercial_sandbox_checkouts from public, anon, authenticated;
grant select on public.bd_commercial_sandbox_checkouts to authenticated;
grant insert (id,owner_id,plan_id,period,amount_cents) on public.bd_commercial_sandbox_checkouts to authenticated;
grant update (state,checkout_id,checkout_link,proof) on public.bd_commercial_sandbox_checkouts to authenticated;
create policy bd_sandbox_checkout_self_read on public.bd_commercial_sandbox_checkouts
  for select to authenticated using ((select auth.uid()) = owner_id and (select public.bd_is_admin()));
create policy bd_sandbox_checkout_self_create on public.bd_commercial_sandbox_checkouts
  for insert to authenticated with check ((select auth.uid()) = owner_id and (select public.bd_is_admin()) and state='creating' and checkout_id is null and checkout_link is null and proof is null);
create policy bd_sandbox_checkout_self_update on public.bd_commercial_sandbox_checkouts
  for update to authenticated using ((select auth.uid()) = owner_id and (select public.bd_is_admin()))
  with check ((select auth.uid()) = owner_id and (select public.bd_is_admin()));
commit;
