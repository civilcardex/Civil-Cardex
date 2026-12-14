-- Clasificación: REQUERIDA POR EL BACKEND — nivel manual 5a (2026-12-12).
-- ═══════════════════════════════════════════════════════════════════════════════
-- TABLA DE INCIDENCIAS: registro MANUAL de caídas del servicio para prorratear
-- crédito cuando una caída supera el umbral (regla de 72 h, Reembolsos 2.1).
-- La registra un humano (SQL Editor / service role): inicio y fin de la
-- caída, módulos afectados, estado del trámite (abierta → cerrada/acreditada)
-- y si el crédito ya se aplicó, para no prorratear dos veces la misma caída.
--
-- Sin policies = deny-all al cliente (patrón app_*): escribe/lee solo el
-- backend vía service_role. registrada_por es quién cargó el registro; si esa
-- cuenta se borra el registro se CONSERVA con registrada_por = null (SET NULL).
--
-- Regla del repo: redefine deployment_schema_version().
begin;

create table if not exists public.app_incidencias (
  id bigint generated always as identity primary key,
  creada_en timestamptz not null default now(),
  inicio timestamptz not null,
  fin timestamptz,
  modulos text[] not null default '{}',
  estado text not null default 'abierta' check (estado in ('abierta', 'cerrada', 'acreditada')),
  notas text,
  credito_aplicado boolean not null default false,
  registrada_por uuid references auth.users(id) on delete set null
);
comment on table public.app_incidencias is
  'Registro manual de caídas para prorrateo de crédito a las 72 h (Reembolsos 2.1): inicio/fin, módulos afectados y si el crédito ya se aplicó.';

alter table public.app_incidencias enable row level security;
revoke all on public.app_incidencias from anon, authenticated;
grant all on public.app_incidencias to service_role;

notify pgrst, 'reload schema';

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═════════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261212000002::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                  -- 20261212000002
-- insert into public.app_incidencias (inicio, modulos)
--   values (now() - interval '80 hours', array['flow']);                      -- estado 'abierta' por default
-- select policyname from pg_policies where tablename = 'app_incidencias';     -- sin filas (deny-all)
