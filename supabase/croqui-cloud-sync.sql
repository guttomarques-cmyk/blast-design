-- BLAST DESIGN: sincronização segura de croquis e revisões por usuário
-- Execute no Supabase SQL Editor uma única vez. Não altera tabelas existentes.
begin;

create table if not exists public.bd_croqui_documents (
  owner_id uuid not null references auth.users(id) on delete cascade,
  croqui_key text not null,
  project_id text,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (owner_id, croqui_key)
);

create index if not exists bd_croqui_documents_project_idx
  on public.bd_croqui_documents(owner_id, project_id);

alter table public.bd_croqui_documents enable row level security;

drop policy if exists "Users can read their own croqui documents" on public.bd_croqui_documents;
create policy "Users can read their own croqui documents"
  on public.bd_croqui_documents for select
  to authenticated using (auth.uid() = owner_id);

drop policy if exists "Users can insert their own croqui documents" on public.bd_croqui_documents;
create policy "Users can insert their own croqui documents"
  on public.bd_croqui_documents for insert
  to authenticated with check (auth.uid() = owner_id);

drop policy if exists "Users can update their own croqui documents" on public.bd_croqui_documents;
create policy "Users can update their own croqui documents"
  on public.bd_croqui_documents for update
  to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

grant select, insert, update on public.bd_croqui_documents to authenticated;

commit;
