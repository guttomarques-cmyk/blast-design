-- Add one administrative module, preserving all existing table policies and grants.
-- The legacy table is optional for a commercial-only installation.
begin;
set local lock_timeout='5s';
do $migration$
declare
 rec record; old_expr text; source text; patched text; fn regprocedure;
 marker text := '''Rascunho de Engenharia'')';
 replacement text := '''Rascunho de Engenharia'',''Pedidos de Serviço'')';
begin
 for rec in select * from (values
   ('public.bd_operational_records','bd_operational_records_module_check'),
   ('bd_commercial_private.module_records','module_records_module_check')
 ) as t(rel,con)
 loop
   if to_regclass(rec.rel) is null and rec.rel='public.bd_operational_records' then continue; end if;
   select pg_get_expr(c.conbin,c.conrelid) into old_expr
     from pg_constraint c where c.conrelid=to_regclass(rec.rel) and c.conname=rec.con and c.contype='c'
     and c.conkey=array[(select attnum from pg_attribute where attrelid=to_regclass(rec.rel) and attname='module' and not attisdropped)]::smallint[];
   if old_expr is null or position('Gestão de Custos' in old_expr)=0 then
    raise exception 'Unrecognized module constraint: %',rec.rel;
   end if;
   if position('Pedidos de Serviço' in old_expr)=0 then
    execute format('alter table %s drop constraint %I, add constraint %I check ((%s) or module=%L)',
      to_regclass(rec.rel),rec.con,rec.con,old_expr,'Pedidos de Serviço');
   end if;
 end loop;
 fn:=to_regprocedure('bd_commercial_private.module_request(uuid,uuid,text,text,uuid,jsonb,integer,uuid,integer)');
 if fn is null then raise exception 'Commercial module RPC not found'; end if;
 source:=pg_get_functiondef(fn);
 if position('Pedidos de Serviço' in source)=0 then
   if (length(source)-length(replace(source,marker,'')))<>length(marker) or position('p_module not in' in source)=0 then
    raise exception 'Unexpected module allowlist; review before migrating';
   end if;
   patched:=replace(source,marker,replacement);
   execute patched;
 end if;
 if position('Pedidos de Serviço' in pg_get_functiondef(fn))=0 then raise exception 'Module allowlist verification failed';end if;
end
$migration$;
commit;
