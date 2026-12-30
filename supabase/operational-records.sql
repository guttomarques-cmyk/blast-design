-- BLAST DESIGN: armazenamento dos registros operacionais
-- Execute este arquivo no Supabase SQL Editor uma única vez.

create table if not exists public.bd_operational_records (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  module text not null check (module in (
    'Projetos','Bancadas','Perfuração','Carregamento','Equipe',
    'Projeto Visual 2D e 3D','Configurações',
    'Controle de Qualidade da Perfuração','Comparativo Planejado × Executado',
    'Pós-Detonação','Sismografia','Gestão de Custos',
    'Documentos','Engenharia Inteligente','Engenharia de Fragmentação','Topografia e Volumetria 3D','Pedidos de Serviço'
  )),
  project_id text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists bd_operational_records_owner_module_idx
  on public.bd_operational_records(owner_id, module, created_at);

alter table public.bd_operational_records enable row level security;

drop policy if exists "Users can read their own operational records" on public.bd_operational_records;
create policy "Users can read their own operational records"
  on public.bd_operational_records for select
  to authenticated using (auth.uid() = owner_id);

drop policy if exists "Users can insert their own operational records" on public.bd_operational_records;
create policy "Users can insert their own operational records"
  on public.bd_operational_records for insert
  to authenticated with check (auth.uid() = owner_id);

drop policy if exists "Users can update their own operational records" on public.bd_operational_records;
create policy "Users can update their own operational records"
  on public.bd_operational_records for update
  to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "Users can delete their own operational records" on public.bd_operational_records;
create policy "Users can delete their own operational records"
  on public.bd_operational_records for delete
  to authenticated using (auth.uid() = owner_id);

grant select, insert, update, delete on public.bd_operational_records to authenticated;
