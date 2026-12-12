import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
export const migrationsDir = fileURLToPath(new URL('../migrations/', import.meta.url));

/** Aplica UNA migración del repo a la base PGlite (PostgreSQL en WebAssembly, en memoria),
 *  quitando solo `create extension pgcrypto` (PGlite ya trae gen_random_uuid). Ej:
 *  `await apply('20261203000004_vigencia_tramos')` con el runner de migrationRunner(db). */
export function migrationRunner(db) {
  return async (name) => {
    const sql = await readFile(`${migrationsDir}${name}.sql`, 'utf8');
    try {
      await db.exec(sql.replace('create extension if not exists pgcrypto;', ''));
    } catch (error) {
      throw new Error(`${name}: ${error.message}`, { cause: error });
    }
  };
}

/** Prepara roles, usuarios y almacenamiento para los contratos SQL (Lenguaje de Consulta Estructurada).
 *  Ej: sin este bootstrap, replaySubscriptionBase no puede crear las tablas de suscripción. */
export async function bootstrapSubscriptions(db) {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid stable language sql as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean);
    create table storage.objects(bucket_id text, name text primary key);
    alter table storage.objects enable row level security;
    create function storage.foldername(text) returns text[] language sql immutable as
      $$ select string_to_array($1, '/') $$;
    grant usage on schema storage to authenticated, anon;
    grant select, insert, update, delete on storage.objects to authenticated, anon;
    create table public.cf_proyectos (
      id uuid primary key default gen_random_uuid(), user_id uuid not null,
      codigo text unique not null, nombre text not null
    );
    create table public.cf_proyecto_general (
      proyecto_id uuid primary key references public.cf_proyectos(id) on delete cascade,
      user_id uuid not null, nombre text, pais text, pais_codigo text, uso text
    );
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions
      to anon, authenticated, service_role;
  `);
}

/** Aplica la base común, con las migraciones de pasarela cuando el caso prueba pagos.
 *  Con `pagos=false` la cadena se corta tras empresa/hardening: sin USD de Lemon ni correos.
 *  Ej: `replaySubscriptionBase(db, apply)` deja registrar_intencion_pago lista para llamar. */
export async function replaySubscriptionBase(db, apply, pagos = true) {
  await apply('20260730000002_civilflow_storage');
  await apply('20260814000001_cm_schema');
  await db.exec(`
    alter table public.cm_config add column if not exists config_listas jsonb default '{}'::jsonb;
    alter table public.cm_config add column if not exists categorias_apu jsonb default '[]'::jsonb;
  `);
  await apply('20260903000000_cm_presupuesto_snaps');
  await apply('20260924000000_suscripciones');
  await apply('20260928000003_precios_bd_y_cota');
  await apply('20260928000004_rename_familia_suscripciones');
  await apply('20261001000000_semestral_descuentos');
  if (pagos) await apply('20261002000001_usd_lemon');
  await apply('20261004000000_suscripciones_empresa');
  await apply('20261005000020_hardening_uuid_seguro_y_anon');
  await apply('20261118000000_cm_doctrina_fixes');
  await apply('20261123000000_cm_save_integrity');
  await apply('20261123000001_cm_read_scope');
  await apply('20261127000000_cm_save_parcial_y_cierre');
  if (!pagos) return;
  await apply('20261124000001_paddle_fulfillment');
  await apply('20261124000002_paddle_state');
  await apply('20261124000003_subscription_emails');
  await apply('20261125000000_failed_payment_emails');
  await apply('20261125000001_failed_payment_email_expiry');
  await apply('20261203000001_catalogo_publico');
  await apply('20261203000002_candado_vigencia');
  await apply('20261203000003_ordenes_recuperables');
}
