-- Clasificación: REQUERIDA POR EL FRONTEND — la ronda de suscripciones/pagos (2026-12-03)
-- pinta /pricing para VISITANTES sin sesión con precios explícitos.
--
-- PUBLICA el RPC obtener_catalogo() a anon: hoy está revocado a anon (20261001000000),
-- así que quien abre /pricing sin sesión ve los LITERALES de referencia del código
-- (catalog.ts) sin poder confirmarlos contra app_precios — y la UI nueva no permite
-- pagar hasta confirmar (botón deshabilitado + sufijo «≈ (precio de referencia)»).
-- Es seguro publicarlo: la función es SECURITY DEFINER sobre app_precios y SOLO expone
-- los 3 precios por módulo (información pública de venta, la misma de la página de
-- precios); sin datos de usuario, sin columnas sensibles, sin parámetros.
-- La verdad del COBRO sigue siendo server-side en crear-checkout (lee app_precios con
-- service_role y verifica el importe esperado del cliente, 409 precio_cambiado).
--
-- Idempotente: solo grants y el bump de versión. Firmas sin cambios → database.types.ts
-- intacto (el tipo de la función ya está generado).
--
-- Regla del repo: toda migración nueva redefine deployment_schema_version() (la consume
-- el gate de deploy, scripts/schemaGate.mjs, antes de publicar el cliente).
begin;

grant execute on function public.obtener_catalogo() to anon;

create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261203000001::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ══════════════════════════════════════════════════════════════════════
-- select has_function_privilege('anon', 'public.obtener_catalogo()', 'execute');  -- true
-- select public.deployment_schema_version();                                     -- 20261203000001
