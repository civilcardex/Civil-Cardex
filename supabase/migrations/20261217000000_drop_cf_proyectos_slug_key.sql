-- Clasificación: REQUERIDA POR EL BACKEND — linter duplicate_index (2026-12-16).
-- ═══════════════════════════════════════════════════════════════════════════════════════
-- Quita el único redundante cf_proyectos_slug_key: la columna `slug` se renombró a
-- `id` en 20261005000003 y quedó con UNIQUE propio; la PK cf_proyectos_pkey (id)
-- ya cubre la unicidad. Sin lectura por slug en el repo.
--
-- PERO 13 FKs de tablas hijas referencian ESE único (no la PK): por eso el drop
-- directo revienta 2BP01. Se suelta con CASCADE (caen las 13 FKs dependientes,
-- verificadas por el error en vivo) y se recrean inmediatamente referenciando la
-- PK cf_proyectos(id) con el mismo nombre y columna proyecto_id.
-- Re-ejecutable (todo IF EXISTS). Regla del repo: redefine
-- deployment_schema_version().
begin;

-- ═══ 1) Soltar el único redundante (CASCADE: caen sus 13 FKs dependientes) ══════
do $fix$
begin
  if exists (
    select 1 from pg_constraint
     where conrelid = 'public.cf_proyectos'::regclass
       and contype = 'u'
       and conname = 'cf_proyectos_slug_key'
  ) then
    alter table public.cf_proyectos drop constraint cf_proyectos_slug_key cascade;
  end if;
end
$fix$;

-- ═══ 2) Recrear las 13 FKs contra la PK (mismo nombre, columna proyecto_id) ══════
alter table public.cf_pisos drop constraint if exists pisos_proyecto_id_fkey;
alter table public.cf_pisos add constraint pisos_proyecto_id_fkey
  foreign key (proyecto_id) references public.cf_proyectos(id) on delete cascade;

alter table public.cf_proyecto_general drop constraint if exists proyecto_general_proyecto_id_fkey;
alter table public.cf_proyecto_general add constraint proyecto_general_proyecto_id_fkey
  foreign key (proyecto_id) references public.cf_proyectos(id) on delete cascade;

alter table public.cf_materiales_proyecto drop constraint if exists materiales_proyecto_proyecto_id_fkey;
alter table public.cf_materiales_proyecto add constraint materiales_proyecto_proyecto_id_fkey
  foreign key (proyecto_id) references public.cf_proyectos(id) on delete cascade;

alter table public.cf_profundidades_proyecto drop constraint if exists profundidades_proyecto_proyecto_id_fkey;
alter table public.cf_profundidades_proyecto add constraint profundidades_proyecto_proyecto_id_fkey
  foreign key (proyecto_id) references public.cf_proyectos(id) on delete cascade;

alter table public.cf_criterios_proyecto drop constraint if exists criterios_proyecto_proyecto_id_fkey;
alter table public.cf_criterios_proyecto add constraint criterios_proyecto_proyecto_id_fkey
  foreign key (proyecto_id) references public.cf_proyectos(id) on delete cascade;

alter table public.cf_planos drop constraint if exists planos_proyecto_id_fkey;
alter table public.cf_planos add constraint planos_proyecto_id_fkey
  foreign key (proyecto_id) references public.cf_proyectos(id) on delete cascade;

alter table public.cf_gas_datos_proyecto drop constraint if exists gas_datos_proyecto_proyecto_id_fkey;
alter table public.cf_gas_datos_proyecto add constraint gas_datos_proyecto_proyecto_id_fkey
  foreign key (proyecto_id) references public.cf_proyectos(id) on delete cascade;

alter table public.cf_ep_datos_proyecto drop constraint if exists ep_datos_proyecto_proyecto_id_fkey;
alter table public.cf_ep_datos_proyecto add constraint ep_datos_proyecto_proyecto_id_fkey
  foreign key (proyecto_id) references public.cf_proyectos(id) on delete cascade;

alter table public.cf_bomba_datos_proyecto drop constraint if exists bomba_datos_proyecto_proyecto_id_fkey;
alter table public.cf_bomba_datos_proyecto add constraint bomba_datos_proyecto_proyecto_id_fkey
  foreign key (proyecto_id) references public.cf_proyectos(id) on delete cascade;

alter table public.cf_anulaciones_bajantes_pluviales drop constraint if exists anulaciones_bajantes_pluviales_proyecto_id_fkey;
alter table public.cf_anulaciones_bajantes_pluviales add constraint anulaciones_bajantes_pluviales_proyecto_id_fkey
  foreign key (proyecto_id) references public.cf_proyectos(id) on delete cascade;

alter table public.cf_anulaciones_canales_pluviales drop constraint if exists anulaciones_canales_pluviales_proyecto_id_fkey;
alter table public.cf_anulaciones_canales_pluviales add constraint anulaciones_canales_pluviales_proyecto_id_fkey
  foreign key (proyecto_id) references public.cf_proyectos(id) on delete cascade;

alter table public.cf_rci_datos_proyecto drop constraint if exists cf_rci_datos_proyecto_proyecto_id_fkey;
alter table public.cf_rci_datos_proyecto add constraint cf_rci_datos_proyecto_proyecto_id_fkey
  foreign key (proyecto_id) references public.cf_proyectos(id) on delete cascade;

alter table public.cf_aparatos_proyecto drop constraint if exists cf_aparatos_proyecto_proyecto_id_fkey;
alter table public.cf_aparatos_proyecto add constraint cf_aparatos_proyecto_proyecto_id_fkey
  foreign key (proyecto_id) references public.cf_proyectos(id) on delete cascade;

notify pgrst, 'reload schema';

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═══════════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261217000000::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                     -- 20261217000000
-- select indexname from pg_indexes where tablename = 'cf_proyectos';             -- solo pkey
-- select conname, pg_get_constraintdef(oid) from pg_constraint
--  where conrelid = 'public.cf_pisos'::regclass and contype = 'f';               -- -> cf_proyectos(id)
