// Cadena REAL de migraciones que ensambla `save_plano_data_impl` vivo sobre PGlite desechable.
// Replay completo de las 150 migraciones del repo (no implementaciones simplificadas): el
// cuerpo final del impl sale de las cirugías regex de ~7 migraciones, incluidas
// 20261204000000 (ramal_final_derivacion), 20261204000004 (extremos_etiquetas) y
// 20261205000000 (circulos_ocultos).
//
// Tres ajustes documentados respecto de la lista cruda de archivos (todos con precedente en
// saveContracts.mjs, que también extrae bloques reales y adapta firmas):
//   1. SWAP: 20260813000004 (renombradas español) se aplica ANTES de las RLS de 20260813,
//      que referencian los nombres en español; en producción esos nombres ya existían.
//   2. DOWN: ninguna migración ejecuta ya su rollback dentro de la cadena (las 8 que lo
//      hacían quedaron como comentarios documentales; 20261221000000 cura los entornos que
//      los aplicaron). EXCEPCIÓN: 20260915000000 se auto-revierte a propósito (su DOWN forma
//      parte del histórico: la función queda ausente hasta que 20261002000000 la recrea, tal
//      como declara 20260924000002: "pendiente en este proyecto"). sqlSinDown() FALLA ante
//      un DOWN ejecutable nuevo: nunca se recorta en silencio.
//   3. EXCLUIDAS: tres migraciones que PGlite no traga (ver EXCLUIDAS para el motivo exacto
//      de cada una); el bloque 3 (PK) de la del medio se reaplica verbatim tras 20261005000026.
//
// Ej: const { db, propietario, proyecto } = await abrirBasePlano();
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { PGlite } = require('@electric-sql/pglite');

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

export const PROPIETARIO = '10000000-0000-4000-8000-000000000001';
export const INTRUSO = '10000000-0000-4000-8000-000000000002';
export const PROYECTO = '20000000-0000-4000-8000-000000000001';
export const PLANO = 1;

// Renombrada adelantada a las RLS de 20260813 (que ya usan los nombres en español).
const ADELANTADA = '20260813000004_renombra_ingles_espanol.sql';
const ANTES_DE = '20260813000001_rls_project_ownership.sql';
// Migraciones que se saltan por completo (PGlite no puede tragarlas; el test NO cubre su contenido).
const EXCLUIDAS = new Map([
  [
    '20260730000003_civilflow_legacy_data_migration.sql',
    'mueve datos de tablas legacy_* que ninguna migración crea (solo existían en la BD productiva original); sin esquema, PGlite no la puede ejecutar',
  ],
  [
    '20261005000025_reparacion_trigger_y_pk.sql',
    'el bloque 1 aborta por construcción contra esta cadena: su regex espera el cuerpo sin paréntesis y la propia cadena escribió `(v_row->>\'proyecto_id\')::bigint`; el fix real del trigger es 20261005000026, el bloque 2 (declare proy_id uuid) lo rehace 20261006000002 con verificación dura, y el bloque 3 (PK) se reaplica verbatim tras 20261005000026',
  ],
  [
    '20261027000000_plan_pdfs_limits.sql',
    'usa regexp_instr, ausente en PGlite 0.6.0 (PostgreSQL 19 wasm): `function regexp_instr(text, unknown, integer, integer, boolean, unknown) does not exist`; solo toca bucket y policies de storage plan_pdfs (PDFs), fuera de la cadena de save_plano_data',
  ],
]);
// La única migración cuyo DOWN forma parte del histórico aplicado (ver cabecera).
const CON_DOWN_HISTORICO = '20260915000000_cf_rpc_campo_proyecto_limpieza.sql';

/** Levanta PGlite con el bootstrap sintético de los otros contratos (roles, auth, storage):
 *  mismos sustitutos que vigenciaTramosContracts — sin ellos las policies y el auth.uid()
 *  (uuid del usuario que la BD resuelve del JWT) no existen. Ej: `auth.uid()` lee
 *  `request.jwt.claim.sub`, que el test fija con set_config al cambiar de usuario. */
async function bootstrap(db) {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(
      id uuid primary key,
      email text,
      raw_user_meta_data jsonb default '{}'::jsonb,
      created_at timestamptz default now()
    );
    create function auth.uid() returns uuid stable language sql as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.role() returns text stable language sql as
      $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
    grant usage on schema auth to authenticated, anon, service_role;
    create schema storage;
    create table storage.buckets(
      id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]
    );
    create table storage.objects(
      id uuid primary key default gen_random_uuid(),
      bucket_id text, name text, owner uuid, metadata jsonb,
      created_at timestamptz default now(), updated_at timestamptz default now()
    );
    alter table storage.objects enable row level security;
    create function storage.foldername(text) returns text[] language sql immutable as
      $$ select string_to_array($1, '/') $$;
    grant usage on schema storage to authenticated, anon, service_role;
    grant select, insert, update, delete on storage.objects to authenticated, anon, service_role;
    -- Permisos predeterminados de Supabase para tablas y funciones creadas por migraciones.
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
    insert into auth.users (id, email) values
      ('${PROPIETARIO}', 'propietario@test.local'),
      ('${INTRUSO}', 'intruso@test.local');
  `);
}

/** Extrae verbatim el bloque 3 (PK de cf_proyectos) de 20261005000025: los tres `do $fix$`
 *  del archivo son independientes y en producción el editor SQL autocomita por sentencia,
 *  así que el PK quedó aplicado aunque el bloque 1 abortara. Ej: devuelve
 *  `do $fix$ ... alter table public.cf_proyectos add primary key (id); ... $fix$;`. */
function bloquePkProyectos() {
  const sql = readFileSync(join(migrationsDir, '20261005000025_reparacion_trigger_y_pk.sql'), 'utf8');
  const bloques = sql.match(/do \$fix\$[\s\S]*?end\n\$fix\$;/g);
  if (!bloques || bloques.length !== 3) {
    throw new Error(`20261005000025: se esperaban 3 bloques do $fix$ y hay ${bloques?.length ?? 0}`);
  }
  return bloques[2];
}

/** Deja solo el UP de una migración. Si la sección `-- DOWN` trae SQL ejecutable, FALLA
 *  (aplicarlo dentro de la cadena deshace el UP de esa misma migración; pasó con 8 que se
 *  repararon en 20261221000000) salvo la excepción histórica, que se aplica con aviso.
 *  Ej: un DOWN con `alter table ... drop column` → Error con archivo y líneas. */
export function sqlSinDown(f, sql) {
  const corte = sql.search(/^-- DOWN/m);
  if (corte < 0) return sql;
  const ejecutables = sql
    .slice(corte)
    .split('\n')
    .map((linea, i) => ({ linea: linea.trim(), n: i + 1 }))
    .filter(({ linea }) => linea && !linea.startsWith('--'));
  if (ejecutables.length > 0) {
    const detalle = ejecutables.map(({ linea, n }) => `DOWN+${n}: ${linea}`).join(' | ');
    if (f !== CON_DOWN_HISTORICO) {
      throw new Error(
        `${f}: la sección DOWN tiene SQL ejecutable (${detalle}). ` +
          'Coméntalo (rollback documental): la cadena completa aplicaría el rollback de su propio UP.',
      );
    }
    console.warn(`[planoChain] ${f}: se aplica su DOWN histórico a propósito (${detalle})`);
    return sql;
  }
  return sql.slice(0, corte);
}

/** Aplica la cadena completa y deja el fixture mínimo (proyecto del propietario). Falla
 *  ruidoso si una migración fuera de EXCLUIDAS no aplica o si un DOWN quedó ejecutable —
 *  nunca un verde con huecos silenciosos. Ej: `await aplicarCadena(db)` deja
 *  `save_plano_data_impl` lista para llamar. */
async function aplicarCadena(db) {
  let files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  files = files.filter((f) => f !== ADELANTADA);
  files.splice(files.indexOf(ANTES_DE), 0, ADELANTADA);

  const fallos = [];
  for (const f of files) {
    if (EXCLUIDAS.has(f)) continue;
    let sql = readFileSync(join(migrationsDir, f), 'utf8');
    // PGlite no trae extensiones: gen_random_uuid existe de fábrica en su Postgres.
    sql = sql.replace(/create extension[^\n]*;\n?/gi, '');
    sql = sqlSinDown(f, sql);
    try {
      await db.exec(sql);
    } catch (error) {
      fallos.push(`${f}: ${String(error.message ?? error).split('\n')[0]}`);
      try { await db.exec('rollback'); } catch { /* sin transacción abierta */ }
    }
  }
  // El bloque PK de la excluida 20261005000025 se reaplica verbatim tras el fix del trigger.
  // Desde 20261217000000 las FKs de las tablas hijas referencian la PK (antes, el único de
  // slug): volver a soltarla aquí fallaría con 2BP01. Si la PK ya es la correcta no hay nada
  // que rehacer; el bloque solo corre en el caso histórico que lo necesitaba.
  const pk = await db.query(`
    select 1 from pg_constraint
     where conrelid = 'public.cf_proyectos'::regclass and contype = 'p'
      and conname = 'cf_proyectos_pkey' and pg_get_constraintdef(oid) = 'PRIMARY KEY (id)'
  `);
  if (pk.rows.length === 0) await db.exec(bloquePkProyectos());

  if (fallos.length > 0) {
    throw new Error(`migraciones de la cadena que no aplicaron:\n  - ${fallos.join('\n  - ')}`);
  }

  // Fixture: proyecto real del propietario (como el cliente lo crea vía save_proyecto).
  await db.exec(`
    insert into public.cf_proyectos (id, user_id, codigo, nombre)
    values ('${PROYECTO}', '${PROPIETARIO}', 'P1', 'Prueba')
  `);
}

/** Abre la base con la cadena completa aplicada y devuelve los handles que usa el contrato.
 *  La sesión queda como superuser; el test cambia de rol con `set role authenticated` +
 *  `set_config('request.jwt.claim.sub', ...)` para actuar como cada usuario. */
export async function abrirBasePlano() {
  const db = new PGlite();
  await bootstrap(db);
  await aplicarCadena(db);
  return { db, propietario: PROPIETARIO, intruso: INTRUSO, proyecto: PROYECTO, plano: PLANO };
}

/** Actúa como un usuario autenticado concreto (el JWT que la BD ve). Ej:
 *  `await como(db, PROPIETARIO)` → la siguiente llamada RPC firma con su uuid. */
export async function como(db, uid) {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid]);
  await db.query("select set_config('request.jwt.claim.role', 'authenticated', false)");
}
