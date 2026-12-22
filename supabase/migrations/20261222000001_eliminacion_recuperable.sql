-- Clasificación: REQUERIDA POR EL BACKEND — borrado de cuenta (ronda 1, 2026-12-22).
-- ═══════════════════════════════════════════════════════════════════════════════
-- ELIMINACIÓN RECUPERABLE Y SEGUIMIENTO CONCURRENTE (hallazgos 1 y 12).
--
-- La edge eliminar-cuenta retiraba los PDFs de Storage ANTES de deleteUser (Supabase
-- no borra una cuenta dueña de objetos) y dejaba UNA fila durable en
-- app_eliminacion_pendientes, pero con dos huecos:
--   · Si deleteUser fallaba de forma repetida, la cuenta quedaba ACTIVA sin
--     archivos y la fila solo decía «auth pendiente» en el detalle, sin un estado
--     que marcara que la eliminación ya había empezado y debía reanudarse.
--   · anotarPendiente sobreescribía las rutas con la vista de UN request y
--     cerrarPendiente cerraba sin guarda: dos requests concurrentes podían perder
--     rutas o dejar PDFs huérfanos tras un Auth ya borrado.
--
-- Esta migración amplía el CHECK de estado con dos valores de seguimiento:
--   · 'en_curso'      → la eliminación ya empezó (fila creada al arrancar, antes
--     de retirar Storage): cualquier reintento la retoma y fusiona, nunca la
--     abandona ni parte de una fila nueva huérfana.
--   · 'auth_pendiente'→ Storage ya retirado, falta solo el borrado de Auth: el
--     siguiente intento lo reintenta (con 404 = éxito) y la reanudación es
--     automática al reentrar la edge con la misma cuenta.
-- La fusión monotónica y el cierre con guarda (solo si estado es abierto y no
-- quedan rutas) viven en la edge (compare-and-set sobre actualizada_en); aquí
-- solo se amplía el CHECK y se reafirma el deny-all al cliente.
-- Idempotente. Regla del repo: redefine deployment_schema_version().
begin;

alter table public.app_eliminacion_pendientes
  drop constraint if exists app_eliminacion_pendientes_estado_check;
alter table public.app_eliminacion_pendientes
  add constraint app_eliminacion_pendientes_estado_check
  check (estado in ('pendiente', 'en_curso', 'auth_pendiente', 'completada', 'descartada'));

revoke all on public.app_eliminacion_pendientes from anon, authenticated;
grant all on public.app_eliminacion_pendientes to service_role;

notify pgrst, 'reload schema';

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═════════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261222000001::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                  -- 20261222000001
-- insert into public.app_eliminacion_pendientes (usuario_id, estado)
--   values ('<uid>', 'en_curso');                                               -- ok
-- insert into public.app_eliminacion_pendientes (usuario_id, estado)
--   values ('<uid>', 'auth_pendiente');                                         -- ok
-- select policyname from pg_policies where tablename = 'app_eliminacion_pendientes';  -- sin filas (deny-all)
