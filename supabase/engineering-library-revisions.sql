-- BLAST DESIGN · Histórico de revisões da Biblioteca Técnica
-- Migração aditiva: preserva versões anteriores dentro do próprio registro do perfil.
-- Não altera políticas RLS nem dados existentes; perfis atuais começam com histórico vazio.

begin;

alter table public.bd_engineering_library
  add column if not exists revision_history jsonb not null default '[]'::jsonb;

alter table public.bd_engineering_library
  drop constraint if exists bd_engineering_library_revision_history_array;

alter table public.bd_engineering_library
  add constraint bd_engineering_library_revision_history_array
  check (jsonb_typeof(revision_history) = 'array');

comment on column public.bd_engineering_library.revision_history is
  'Snapshots imutáveis das revisões anteriores de perfis técnicos.';

commit;
