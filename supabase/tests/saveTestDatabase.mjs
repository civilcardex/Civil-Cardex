// Preparación de la base desechable para saveContracts: siembra el esqueleto mínimo
// (auth y empresa_* simulados) y aplica las migraciones REALES de guardado, en el
// mismo orden que hacía el script monolítico. Recibe la conexión ya creada por la
// entrada y devuelve esa MISMA conexión (`db`) junto con los helpers que cierran
// sobre ella; la entrada conserva el único `db.close()` dentro de su `finally`.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const owner = '10000000-0000-4000-8000-000000000001';
const reader = '10000000-0000-4000-8000-000000000002';
const stranger = '10000000-0000-4000-8000-000000000003';
const editor = '10000000-0000-4000-8000-000000000004';
const project = '20000000-0000-4000-8000-000000000001';
const otherProject = '20000000-0000-4000-8000-000000000002';
const state = {
  factoresPrestaciones: [],
  cargos: [],
  proveedores: [],
  cuadrillas: [],
  equipos: [],
  insumos: [],
  apus: [],
  presupuestos: [],
};

export async function prepareSaveTestDatabase(db) {
  // Aplica una migración real quitando solo el CREATE EXTENSION pgcrypto (PGlite ya trae
  // gen_random_uuid); cualquier otro fallo aborta la corrida con el nombre del archivo.
  // Las rutas se resuelven desde ESTE módulo: vive en la misma carpeta que la entrada
  // (supabase/tests/), así que `../migrations/...` apunta a supabase/migrations/ igual
  // que cuando `apply` y los `readFile` de abajo vivían en saveContracts.mjs.
  async function apply(name) {
    const sql = await readFile(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8');
    try {
      await db.exec(sql.replace('create extension if not exists pgcrypto;', ''));
    } catch (error) {
      throw new Error(`${name}: ${error.message}`, { cause: error });
    }
  }

  const as = (id) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  const version = async () =>
    (
      await db.query(
        "select to_jsonb(updated_at) #>> '{}' as token from public.cm_proyectos where id=$1",
        [project],
      )
    ).rows[0].token;
  const versionPlano = async () =>
    (
      await db.query("select to_jsonb(updated_at) #>> '{}' as token from public.cf_planos where id=1")
    ).rows[0].token;
  const save = async (patch, base) =>
    (
      await db.query('select public.cm_save_state_versioned($1, $2, $3) as token', [
        project,
        JSON.stringify({ ...state, ...patch }),
        base,
      ])
    ).rows[0].token;
  /** Guarda el payload EXACTO (H-07/D-07): distingue colección OMITIDA de colección VACÍA. */
  const saveCrudo = async (payload, base) =>
    (
      await db.query('select public.cm_save_state_versioned($1, $2, $3) as token', [
        project,
        JSON.stringify(payload),
        base,
      ])
    ).rows[0].token;

  const read = async (id) =>
    (await db.query('select public.cm_get_data($1) as snapshot', [id])).rows[0].snapshot;
  const rename = () =>
    db.query('update public.cm_proyectos set nombre = nombre where id = $1 returning id', [
      project,
    ]);
  const savePlan = async (token) =>
    (
      await db.query('select public.save_plano_data_versioned(1, \'{"v":1}\', $1) as token', [
        token,
      ])
    ).rows[0].token;
  const pdfs = () => db.query("select name from storage.objects where bucket_id = 'plan_pdfs'");
  const addPdf = () =>
    db.query("insert into storage.objects values ('plan_pdfs', $1)", [`${owner}/nuevo.pdf`]);

  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid stable language sql as
      $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean);
    create table storage.objects(bucket_id text, name text primary key);
    alter table storage.objects enable row level security;
    create function storage.foldername(text) returns text[] language sql immutable as
      $$ select string_to_array($1, '/') $$;
    grant usage on schema storage to authenticated, anon;
    grant select, insert, update, delete on storage.objects to authenticated, anon;
    create function public.acceso_modulo(uuid, text) returns boolean language sql as $$ select true $$;
    create function public.empresa_escritura(uuid, text) returns boolean language sql as
      $$ select $1 = '${owner}' and auth.uid() = '${editor}' $$;
    create function public.empresa_lectura(uuid, text) returns boolean language sql as
      $$ select $1 = '${owner}' and auth.uid() in ('${reader}', '${editor}') $$;
    create table public.cf_proyectos(id uuid primary key, user_id uuid);
    create table public.cf_planos(
      id bigint primary key, user_id uuid, updated_at timestamptz, payload jsonb,
      proyecto_id uuid, name text, nivel integer, scale numeric, status text,
      origen_x_px numeric, origen_y_px numeric, factor_x numeric, factor_y numeric,
      cal_global boolean, defined_scale numeric
    );
    create function public.save_plano_data_impl(bigint, jsonb) returns void language sql as
      $$ update public.cf_planos set payload = $2 where id = $1 $$;
    insert into auth.users values ('${owner}'), ('${reader}'), ('${stranger}'), ('${editor}');
  `);
  await apply('20260730000002_civilflow_storage');
  // Aplicar el bloque real de Storage; empresa_* es el contrato simulado de membresía.
  const company = await readFile(
    new URL('../migrations/20261005000000_empresa_escritura.sql', import.meta.url),
    'utf8',
  );
  const storage = company.match(
    /create or replace function public\.uuid_seguro[\s\S]*?(?=-- ═══ VERIFICACIÓN)/,
  );
  assert.ok(storage, 'bloque de políticas PDF');
  await db.exec(storage[0]);
  await apply('20260814000001_cm_schema');
  // Las policies de empresa reales se despliegan por separado. El fixture representa un miembro con lectura.
  await db.exec(`
    alter table public.cm_config add column if not exists config_listas jsonb default '{}'::jsonb;
    alter table public.cm_config add column if not exists categorias_apu jsonb default '[]'::jsonb;
    grant select on all tables in schema public to authenticated;
    grant insert on public.cm_config to authenticated;
    grant update on public.cm_proyectos to authenticated;
    create policy cm_fixture_shared on public.cm_proyectos for select to authenticated
      using (public.empresa_lectura(user_id, 'manage'));
    create policy cm_fixture_shared on public.cm_proveedores for select to authenticated
      using (public.empresa_lectura(user_id, 'manage'));
    insert into public.cm_proyectos(id,user_id,codigo,nombre) values
      ('${project}','${owner}','P1','Prueba'), ('${otherProject}','${stranger}','P2','Otro');
    insert into public.cm_proveedores(id,user_id,proyecto_id,codigo)
      values ('otro','${stranger}','${otherProject}','otro');
    insert into public.cf_proyectos values ('${project}','${owner}');
    -- Adelanta el reloj para que todos los guardados del plano avancen por microsegundos.
    insert into public.cf_planos (id,user_id,updated_at,payload,proyecto_id)
      values (1,'${owner}',date_trunc('milliseconds', clock_timestamp()) + interval '1 day 456 microseconds','{}','${project}');
    insert into storage.objects values ('plan_pdfs', '${owner}/plano.pdf');
  `);
  await apply('20260903000000_cm_presupuesto_snaps');
  await apply('20261118000000_cm_doctrina_fixes');
  await apply('20261123000000_cm_save_integrity');
  await apply('20261123000001_cm_read_scope');
  await apply('20261123000002_save_versions');
  await apply('20261127000000_cm_save_parcial_y_cierre');
  const metaSql = await readFile(
    new URL('../migrations/20260925000000_repara_rpcs_reaplicacion_vieja.sql', import.meta.url),
    'utf8',
  );
  const metaRpc = metaSql.match(
    /create or replace function public\.save_planos_meta\([\s\S]*?\$\$;/,
  );
  assert.ok(metaRpc, 'definición de guardado de metadatos');
  await db.exec(metaRpc[0].replace('p_proyecto_id bigint', 'p_proyecto_id uuid'));
  await apply('20261124000000_cf_separate_drawing_version');

  return {
    db,
    owner,
    reader,
    stranger,
    editor,
    project,
    otherProject,
    state,
    as,
    version,
    versionPlano,
    save,
    saveCrudo,
    read,
    rename,
    savePlan,
    pdfs,
    addPdf,
  };
}
