-- BLAST DESIGN · Biblioteca técnica da Engenharia Inteligente
-- Migração isolada: cria somente uma tabela nova e suas próprias políticas RLS.
-- Não altera tabelas, políticas ou permissões existentes.
-- Execute uma única vez no Supabase SQL Editor antes de habilitar a sincronização em nuvem.

begin;

create table if not exists public.bd_engineering_library (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id text,
  entry_type text not null check (entry_type in ('catalog_option', 'profile')),
  category text not null,
  name text not null,
  description text not null default '',
  payload jsonb not null default '{}'::jsonb,
  source text not null default 'manual',
  revision integer not null default 1 check (revision > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bd_engineering_library_name_not_blank check (length(trim(name)) > 0)
);

create index if not exists bd_engineering_library_owner_scope_idx
  on public.bd_engineering_library(owner_id, project_id, entry_type, category, is_active);

create index if not exists bd_engineering_library_updated_idx
  on public.bd_engineering_library(owner_id, updated_at desc);

-- Impede duplicação de opções ativas no mesmo escopo.
create unique index if not exists bd_engineering_library_catalog_unique_idx
  on public.bd_engineering_library(owner_id, coalesce(project_id, ''), category, lower(name))
  where entry_type = 'catalog_option' and is_active = true;

alter table public.bd_engineering_library enable row level security;

drop policy if exists "Engineering library owners can read their entries" on public.bd_engineering_library;
create policy "Engineering library owners can read their entries"
  on public.bd_engineering_library for select
  to authenticated using (auth.uid() = owner_id);

drop policy if exists "Engineering library owners can insert their entries" on public.bd_engineering_library;
create policy "Engineering library owners can insert their entries"
  on public.bd_engineering_library for insert
  to authenticated with check (auth.uid() = owner_id);

drop policy if exists "Engineering library owners can update their entries" on public.bd_engineering_library;
create policy "Engineering library owners can update their entries"
  on public.bd_engineering_library for update
  to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "Engineering library owners can delete their entries" on public.bd_engineering_library;
create policy "Engineering library owners can delete their entries"
  on public.bd_engineering_library for delete
  to authenticated using (auth.uid() = owner_id);

grant select, insert, update, delete on public.bd_engineering_library to authenticated;

commit;
