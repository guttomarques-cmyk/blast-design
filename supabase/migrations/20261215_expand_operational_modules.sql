-- BLAST DESIGN | Expansão compatível dos módulos operacionais
-- Preserva todos os valores já gravados e libera os módulos atuais.
-- Não altera registros, permissões, políticas RLS ou tabelas do Portal do Cliente.
-- Pode ser executada novamente sem perder valores existentes.

do $$
declare
  v_values text;
  v_constraint record;
begin
  if to_regclass('public.bd_operational_records') is null then
    raise exception 'A tabela public.bd_operational_records não existe. Execute primeiro a migração original de registros operacionais.';
  end if;

  -- Inclui os valores já existentes no banco, inclusive rótulos antigos,
  -- além dos módulos usados pela versão atual do BLAST DESIGN.
  select string_agg(format('%L', module), ', ' order by module)
    into v_values
    from (
      select distinct module
        from public.bd_operational_records
      union
      select unnest(array[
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
        'Projeto Visual 2D e 3D'
      ]::text[]) as module
    ) allowed_modules;

  -- Remove somente CHECK constraints que efetivamente mencionam a coluna module.
  for v_constraint in
    select c.conname
      from pg_constraint c
     where c.conrelid = 'public.bd_operational_records'::regclass
       and c.contype = 'c'
       and pg_get_constraintdef(c.oid) ilike '%module%'
  loop
    execute format(
      'alter table public.bd_operational_records drop constraint %I',
      v_constraint.conname
    );
  end loop;

  execute format(
    'alter table public.bd_operational_records add constraint bd_operational_records_module_check check (module in (%s))',
    v_values
  );
end
$$;
