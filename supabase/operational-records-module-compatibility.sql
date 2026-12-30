-- Migração de compatibilidade. Aplicar em ambiente de teste primeiro.
-- Preserva dados, tabelas, permissões e RLS. Nenhum DELETE/UPDATE de registros.
-- Antes de executar em produção: verificar backup e nome/definição dos CHECKs atuais.
begin;
set local lock_timeout = '5s';

-- Uma instalação personalizada pode ter outros CHECKs sobre module.
-- Interrompe em vez de remover uma restrição não reconhecida.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.bd_operational_records'::regclass
      and conname = 'bd_operational_records_module_check'
      and contype = 'c'
      and conkey = array[(select attnum from pg_attribute
        where attrelid = 'public.bd_operational_records'::regclass
          and attname = 'module' and not attisdropped)]::smallint[]
  ) then
    raise exception 'Restrição de módulo não reconhecida. Revise o esquema antes de aplicar.';
  end if;
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.bd_operational_records'::regclass and contype = 'c'
      and (select attnum from pg_attribute
        where attrelid = 'public.bd_operational_records'::regclass
          and attname = 'module' and not attisdropped) = any(conkey)
      and conname <> 'bd_operational_records_module_check'
  ) then
    raise exception 'Há restrições adicionais de módulo. Revise o esquema antes de aplicar.';
  end if;
end $$;

alter table public.bd_operational_records
  drop constraint bd_operational_records_module_check,
  add constraint bd_operational_records_module_check check (module in (
    'Projetos','Bancadas','Perfuração','Carregamento','Equipe',
    'Projeto Visual 2D e 3D','Configurações',
    'Controle de Qualidade da Perfuração','Comparativo Planejado × Executado',
    'Pós-Detonação','Sismografia','Gestão de Custos',
    'Documentos','Engenharia Inteligente','Engenharia de Fragmentação','Topografia e Volumetria 3D','Pedidos de Serviço'
  ));

-- Se existir um módulo personalizado não contemplado, a validação acima falha
-- e a transação inteira é revertida; dados e restrição anterior são preservados.
commit;
