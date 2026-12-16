-- BLAST DESIGN | Expansão compatível dos módulos operacionais
-- Migração aditiva: amplia somente os valores aceitos na coluna module.
-- Não altera registros, permissões, políticas RLS ou tabelas do Portal do Cliente.
-- Pode ser executada mais de uma vez.

do $$
declare
  v_constraint text;
begin
  select c.conname
    into v_constraint
    from pg_constraint c
   where c.conrelid = 'public.bd_operational_records'::regclass
     and c.contype = 'c'
     and pg_get_constraintdef(c.oid) ilike '%module%'
   order by c.conname
   limit 1;

  if v_constraint is not null then
    execute format(
      'alter table public.bd_operational_records drop constraint %I',
      v_constraint
    );
  end if;
end
$$;

alter table public.bd_operational_records
  add constraint bd_operational_records_module_check
  check (module in (
    -- Módulos atuais
    'Projetos',
    'Bancadas',
    'Perfuração',
    'Controle de Qualidade da Perfuração',
    'Comparativo Planejado × Executado',
    'Carregamento',
    'Pós-Detonação',
    'Sismografia',
    'Gestão de Custos',
    'Equipe',
    'Configurações',
    'Documentos',
    'Croqui de Perfuração',

    -- Valores antigos preservados para compatibilidade com registros legados
    'Projeto Visual 2D e 3D'
  ));
