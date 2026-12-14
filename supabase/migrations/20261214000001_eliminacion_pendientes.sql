-- Clasificación: REQUERIDA POR EL BACKEND — borrado de cuenta (nivel manual 5a, 2026-12-14).
-- ═══════════════════════════════════════════════════════════════════════════════
-- LIMPIEZAS DE STORAGE PENDIENTES TRAS BORRAR LA CUENTA (H-02).
--
-- La edge eliminar-cuenta borra primero el usuario de Auth (las FK de BD lo
-- resuelven todo en la misma sentencia: app_pagos SET NULL, membresías y
-- contenido por CASCADE) y DESPUÉS retira los PDFs de Storage, que son un
-- sistema aparte: si ese retiro falla, la cuenta ya no existe y no hay nada
-- que «desandar». Esta tabla es la constancia persistente de ese fallo: cada
-- fila guarda las rutas que quedaron sin retirar para que el operador (vía
-- SQL Editor o un RPC service_role) reintente el retiro; retirar dos veces
-- la misma ruta es inofensivo.
--
-- usuario_id NO lleva FK a auth.users a propósito: la fila se inserta cuando
-- el usuario YA fue borrado, así que la referencia fallaría siempre. Es solo
-- una etiqueta de qué prefijo quedó huérfano.
--
-- Sin policies = deny-all al cliente (patrón app_*): escribe/lee solo el
-- backend vía service_role. Idempotente (create table if not exists).
-- Regla del repo: redefine deployment_schema_version().
begin;

create table if not exists public.app_eliminacion_pendientes (
  id bigint generated always as identity primary key,
  creada_en timestamptz not null default now(),
  usuario_id uuid not null,
  bucket text not null default 'plan_pdfs',
  rutas text[] not null default '{}',
  estado text not null default 'pendiente' check (estado in ('pendiente', 'completada', 'descartada')),
  detalle text,
  intentos int not null default 0,
  actualizada_en timestamptz not null default now(),
  resuelta_en timestamptz
);
comment on table public.app_eliminacion_pendientes is
  'Limpiezas de Storage sin completar tras borrar una cuenta (H-02): rutas de plan_pdfs a retirar por el operador; service_role only.';
comment on column public.app_eliminacion_pendientes.usuario_id is
  'Prefijo del usuario ya borrado; sin FK a auth.users porque se inserta después del borrado.';

alter table public.app_eliminacion_pendientes enable row level security;
revoke all on public.app_eliminacion_pendientes from anon, authenticated;
grant all on public.app_eliminacion_pendientes to service_role;

notify pgrst, 'reload schema';

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═════════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261214000001::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                  -- 20261214000001
-- insert into public.app_eliminacion_pendientes (usuario_id, rutas)
--   values ('<uid ya borrado>', array['<uid>/proy/1.pdf']);                   -- estado 'pendiente'
-- select policyname from pg_policies where tablename = 'app_eliminacion_pendientes';  -- sin filas (deny-all)
