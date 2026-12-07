-- Clasificación: REQUERIDA POR EL BACKEND — linter 0003/0006 sobre cf_aparatos_proyecto (2026-12-07).
-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- LECTURA DE cf_aparatos_proyecto: UNA sola policy SELECT para authenticated.
--
-- Dos problemas que el linter de Supabase reportó en la tabla:
--   1) DRIFT: la BD viva tiene una policy `cf_aparatos_proyecto_propietario` que NO existe en
--      ninguna migración committed (creada a mano en SQL Editor). Junto con la del repo queda
--      el lint 0006 (dos policies PERMISSIVE para el mismo rol+acción: se evalúan TODAS).
--   2) Lint 0003: la policy del repo evalúa auth.uid() por fila. Envuelta en
--      (select auth.uid()) se calcula UNA vez por query.
--
-- La combinada conserva EXACTAMENTE la semántica (es un OR): dueño lee lo suyo y los miembros
-- con asiento leen vía empresa_lectura(user_id, 'flow'). INSERT/UPDATE/DELETE no se tocan —
-- la escritura va por save_aparatos_proyecto (SECURITY DEFINER con check de propiedad).
-- Patrón conocido: el mismo dedupe se hizo en cf_aparatos_usuario (20261005000023).
-- Re-ejecutable. Regla del repo: redefine deployment_schema_version().
begin;

-- Preflight: sin la migración de la tabla no hay nada que dedupe.
do $do$
begin
  if not exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'cf_aparatos_proyecto'
  ) then
    raise exception 'cf_aps_lectura: falta la tabla cf_aparatos_proyecto — aplique antes 20261201000000_cf_aps_copia_proyecto.sql';
  end if;
end $do$;

-- ═══ 1) Fuera el duplicado con drift (el dueño ya queda cubierto por la combinada) ════════
drop policy if exists cf_aparatos_proyecto_propietario on public.cf_aparatos_proyecto;
drop policy if exists cf_aparatos_proyecto_propietario_leer on public.cf_aparatos_proyecto;

-- ═══ 2) Lectura: UNA policy permissive con auth.uid() en InitPlan ═════════════════════════
drop policy if exists cf_aparatos_proyecto_lectura_empresa on public.cf_aparatos_proyecto;
create policy cf_aparatos_proyecto_lectura_empresa on public.cf_aparatos_proyecto
  for select to authenticated
  using ((select auth.uid()) = user_id or empresa_lectura(user_id, 'flow') is true);

notify pgrst, 'reload schema';

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═══════════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261207000001::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═════════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                        -- 20261207000001
-- select policyname, cmd, roles from pg_policies
--  where tablename = 'cf_aparatos_proyecto';   -- SELECT: SOLO lectura_empresa (sin propietario)
