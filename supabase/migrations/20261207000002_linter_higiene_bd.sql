-- Clasificación: REQUERIDA POR EL BACKEND — linter 0001/0004/0005 sobre la BD viva (2026-12-07).
-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- HIGIENE DE BD según el linter de Supabase:
--   1) PK de cf_proyectos (lint 0004 NO PRIMARY KEY): la reparación de 20261005000025 (bloque 3)
--      es condicional y en esta instancia no llegó a aplicarse — la tabla VIVA quedó sin PK
--      (riesgo de replicación/ORM). Mismo bloque, idempotente: si ya hay PK sobre id, no toca.
--   2) FKs sin índice (lint 0001): app_paddle_customers.user_id y las 3 de
--      app_subscription_emails (pago_id, suscripcion_id, user_id). Tablas chicas, pero un
--      DELETE/UPDATE del padre sin índice hace full scan sobre el hijo.
-- Los `unused_index` (lint 0005, ~30) NO se tocan: la BD es joven y pg_stat no tiene tráfico
-- suficiente para condenarlos — se revisan con uso real.
-- Re-ejecutable. Regla del repo: redefine deployment_schema_version().
begin;

-- ═══ 1) PK de cf_proyectos sobre id (bloque 3 de 20261005000025, verbatim) ════════════════
do $fix$
declare
  conname_actual text;
begin
  if not exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'cf_proyectos'
  ) then
    raise exception 'linter_higiene: falta la tabla cf_proyectos';
  end if;
  select c.conname into conname_actual
    from pg_constraint c join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
   where n.nspname = 'public' and t.relname = 'cf_proyectos' and c.contype = 'p';
  if conname_actual is null then
    alter table public.cf_proyectos add primary key (id);
  elsif conname_actual <> 'cf_proyectos_pkey' or not exists (
    select 1 from pg_constraint c
     where c.conrelid = 'public.cf_proyectos'::regclass and c.contype = 'p'
       and 'id'::name = any(c.conkey::name[])
  ) then
    execute format('alter table public.cf_proyectos drop constraint %I', conname_actual);
    alter table public.cf_proyectos add primary key (id);
  end if;
end
$fix$;

-- ═══ 2) Índices de FK que el linter reporta sin cobertura ═════════════════════════════════
create index if not exists idx_app_paddle_customers_user
  on public.app_paddle_customers (user_id);
create index if not exists idx_app_subscription_emails_pago
  on public.app_subscription_emails (pago_id);
create index if not exists idx_app_subscription_emails_suscripcion
  on public.app_subscription_emails (suscripcion_id);
create index if not exists idx_app_subscription_emails_user
  on public.app_subscription_emails (user_id);

notify pgrst, 'reload schema';

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═══════════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261207000002::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═════════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                     -- 20261207000002
-- select constraint_type from information_schema.table_constraints
--  where table_name = 'cf_proyectos' and constraint_type = 'PRIMARY KEY';        -- 1 fila
-- select indexname from pg_indexes
--  where tablename in ('app_paddle_customers','app_subscription_emails');        -- 4 nuevas
