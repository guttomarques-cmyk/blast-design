-- BLAST DESIGN: índices de suporte às chaves estrangeiras do Portal e Convites.
-- Não altera registros, permissões ou regras RLS.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
create index if not exists bd_demo_invites_created_by_idx on public.bd_demo_invites (created_by);
create index if not exists bd_project_access_user_id_idx on public.bd_project_access (user_id);
create index if not exists bd_project_files_project_id_idx on public.bd_project_files (project_id);
commit;
