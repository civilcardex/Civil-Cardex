-- Clasificación: REQUERIDA POR EL FRONTEND — la consume el gate de deploy
-- (scripts/schemaGate.mjs, H-07 del plan de remediación 2026-12-03).
--
-- Sonda SOLO LECTURA: deployment_contratos_requeridos() responde un mapa jsonb de
-- booleans, uno por contrato (firma EXACTA de función) que el cliente llama vía
-- PostgREST. El gate H-07 anterior aceptaba un destino con la versión correcta y el
-- parche de presupuestos aunque le FALTARA otro contrato (p. ej. una restauración de
-- BD desde dump parcial); con esta sonda el gate falla NOMBRANDO los ausentes.
-- to_regprocedure no ejecuta nada y no toca datos: solo resuelve la firma en pg_proc.
--
-- Firmas verificadas contra las migraciones y src/lib/database.types.ts (Functions):
--   cm_save_project_state_patch(uuid,jsonb,jsonb)  -> 20261202000004/00007 (reintentos del parche).
--   get_proyecto_data(uuid)                        -> 20261202000005 (carga de proyecto af).
--   pais_codigo_normativo(text)                    -> 20261202000000 (dependencia interna de save_proyecto).
--   save_proyecto(text,text,text,text)             -> 20261126000000/20261128000000 (alta de proyecto con pais).
--   cf_set_project_country(uuid,text)              -> 20261202000003 (pais del proyecto af).
--   cf_set_normative_evidence(uuid,text,boolean,text) -> 20261202000003 (evidencia normativa).
--   save_cf_network_material(uuid,text,text)       -> 20261126000000 (material por red antes de pisos).
--
-- Regla del repo: toda migración nueva redefine deployment_schema_version() (la consume
-- el gate de deploy, scripts/schemaGate.mjs, antes de publicar el cliente).
begin;

create or replace function public.deployment_contratos_requeridos()
returns jsonb
language sql
stable
set search_path = '' as $$
  select jsonb_build_object(
    'cm_save_project_state_patch', to_regprocedure('public.cm_save_project_state_patch(uuid,jsonb,jsonb)') is not null,
    'get_proyecto_data',           to_regprocedure('public.get_proyecto_data(uuid)') is not null,
    'pais_codigo_normativo',       to_regprocedure('public.pais_codigo_normativo(text)') is not null,
    'save_proyecto_pais',          to_regprocedure('public.save_proyecto(text,text,text,text)') is not null,
    'cf_set_project_country',      to_regprocedure('public.cf_set_project_country(uuid,text)') is not null,
    'cf_set_normative_evidence',   to_regprocedure('public.cf_set_normative_evidence(uuid,text,boolean,text)') is not null,
    'save_cf_network_material',    to_regprocedure('public.save_cf_network_material(uuid,text,text)') is not null
  );
$$;
revoke all on function public.deployment_contratos_requeridos() from public;
grant execute on function public.deployment_contratos_requeridos() to anon, authenticated;

create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261202000008::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;
