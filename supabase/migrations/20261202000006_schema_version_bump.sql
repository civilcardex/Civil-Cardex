-- Clasificación: REQUERIDA POR EL FRONTEND — la consume el gate de deploy (scripts/schemaGate.mjs) para verificar el esquema antes de publicar.
-- Existe para eliminar el número hardcoded del YAML de CI: toda migración nueva debe redefinir deployment_schema_version() con su propio prefijo.
begin;

create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261202000006::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;
