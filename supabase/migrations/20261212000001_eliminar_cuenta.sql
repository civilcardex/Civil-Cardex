-- Clasificación: REQUERIDA POR EL BACKEND — borrado de cuenta (nivel manual 5a, 2026-12-12).
-- ═══════════════════════════════════════════════════════════════════════════════════════
-- BORRADO DE CUENTA: qué se conserva y por qué.
--
-- Al borrar el usuario en Auth (auth.admin.deleteUser desde la edge
-- eliminar-cuenta), el CASCADE de las FK a auth.users(id) arrastra TODO el
-- contenido (cf_*, cm_*, app_suscripciones, app_suscripciones_miembros,
-- app_vigencia_tramos) — eso es la cuenta y debe morir con ella.
--
-- EXCEPCIÓN: app_pagos es el LEDGER contable (referencia, monto, txn_id de
-- Paddle, estado). Por deber de facturación/auditoría esas filas se CONSERVAN,
-- pero ANONIMIZADAS: user_id → null desvincula la fila de la identidad del
-- usuario sin perder el rastro del cobro. Por eso esta migración:
--   1) app_pagos.user_id pasa a ON DELETE SET NULL + DROP NOT NULL (la
--      constraint se localiza por pg_constraint — nombre real en la BD viva,
--      sin asumir el default de Postgres); desde aquí, borrar el usuario ya
--      no puede arrastrarse los pagos ni fallar por el NOT NULL.
--   2) preparar_eliminacion_cuenta(p_uid): la edge la llama ANTES de borrar
--      el usuario para (a) anonimizar sus pagos cuanto antes y (b) quitarlo
--      como miembro y quitar a los miembros de SUS suscripciones (quedan
--      huérfanos de titular cuando la suscripción cae por CASCADE).
--      Solo service_role: ningún cliente debe poder anonimizar pagos ajenos.
--
-- Los archivos de Storage (bucket plan_pdfs) NO los toca esta migración: los
-- borra la edge antes de llamar al RPC (ver supabase/functions/eliminar-cuenta).
-- app_paddle_customers.user_id ya es SET NULL desde 20261203000003 — no se toca.
--
-- Idempotente: reaplicar no recrea la FK si ya está en SET NULL y el ALTER
-- DROP NOT NULL es no-op. Regla del repo: redefine deployment_schema_version().
begin;

-- ═══ 1) app_pagos.user_id: CASCADE → SET NULL y nullable ════════════════════
alter table public.app_pagos alter column user_id drop not null;

do $do$
declare
  v_con text;
  v_del char;
  v_att smallint;
begin
  select a.attnum into v_att
    from pg_attribute a
   where a.attrelid = 'public.app_pagos'::regclass
     and a.attname = 'user_id' and not a.attisdropped;
  if v_att is null then
    raise exception 'eliminar_cuenta: falta la columna user_id en app_pagos';
  end if;
  select c.conname, c.confdeltype into v_con, v_del
    from pg_constraint c
   where c.conrelid = 'public.app_pagos'::regclass
     and c.contype = 'f'
     and c.confrelid = 'auth.users'::regclass
     and v_att = any (c.conkey);
  if v_con is null then
    raise exception 'eliminar_cuenta: app_pagos no tiene FK de user_id a auth.users';
  end if;
  -- confdeltype 'n' = SET NULL: ya está bien (re-ejecución), no tocar.
  if v_del is distinct from 'n' then
    execute format('alter table public.app_pagos drop constraint %I', v_con);
    execute format(
      'alter table public.app_pagos add constraint %I '
      || 'foreign key (user_id) references auth.users(id) on delete set null',
      v_con);
  end if;
end $do$;

-- ═══ 2) Preparación del borrado (la llama la edge ANTES de deleteUser) ═══════
create or replace function public.preparar_eliminacion_cuenta(p_uid uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_uid is null then raise exception 'uid_requerido'; end if;
  -- Ledger contable anonimizado: la fila se conserva (monto/referencia/txn),
  -- solo pierde el vínculo con la identidad que se va a borrar.
  update public.app_pagos set user_id = null where user_id = p_uid;
  -- Membresías: el usuario como miembro de suscripciones ajenas, y los
  -- miembros de SUS suscripciones (sin titular, no deben sobrevivir).
  delete from public.app_suscripciones_miembros
   where user_id = p_uid
      or suscripcion_id in (select id from public.app_suscripciones where user_id = p_uid);
end;
$$;
comment on function public.preparar_eliminacion_cuenta(uuid) is
  'Anonimiza los pagos (user_id=null, se conservan por deber contable) y limpia membresías antes de que la edge borre el usuario de Auth; el resto lo arrastra el CASCADE. Solo service_role.';
revoke all on function public.preparar_eliminacion_cuenta(uuid) from public, anon, authenticated;
grant execute on function public.preparar_eliminacion_cuenta(uuid) to service_role;

notify pgrst, 'reload schema';

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═════════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261212000001::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                  -- 20261212000001
-- select confdeltype from pg_constraint c
--   join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
--  where c.conrelid = 'public.app_pagos'::regclass and c.contype = 'f'
--    and a.attname = 'user_id';                                               -- 'n' (SET NULL)
-- select is_nullable from information_schema.columns
--  where table_name = 'app_pagos' and column_name = 'user_id';                -- YES
-- select public.preparar_eliminacion_cuenta('<uid>'); -- pagos con user_id null + membresías fuera
