// Contratos SQL de la COPIA DE APARATOS POR PROYECTO (plan aparatos 2026-11-30):
// crear → copia guardada; editar por proyecto (no contamina la cuenta ni otro proyecto);
// reabrir carga la copia; revisión rechaza escrituras cruzadas (dos clientes no se pisan);
// dueño/edita/lee; payload malformado rechazado. Base desechable PGlite, sin servicios.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
const db = new PGlite();
const owner = '10000000-0000-4000-8000-000000000001';
const editor = '10000000-0000-4000-8000-000000000002';
const reader = '10000000-0000-4000-8000-000000000003';
const proyecto = '20000000-0000-4000-8000-000000000001';
const otroProyecto = '20000000-0000-4000-8000-000000000002';
const aps = [
  {
    client_id: 'lvro',
    s: 'Lvro',
    n: 'Lavadero',
    g: 'h',
    ucaf: 0.75,
    ucac: 0.75,
    ud: 2,
    pmin: 0.51,
    pmax: 5.63,
    qg: 0,
    ctrl: 'Llave',
    blk_ud: false,
    procedencia: 'norma',
  },
];

const as = (id) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
const save = (pid, revision) =>
  db.query('select public.save_aparatos_proyecto($1, $2, $3) as rev', [
    pid,
    JSON.stringify(aps),
    revision ?? null,
  ]);
const leer = async (pid) =>
  (
    await db.query(
      'select ucaf, ucac, ud, procedencia from public.cf_aparatos_proyecto where proyecto_id = $1 order by client_id',
      [pid],
    )
  ).rows;

try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid stable language sql as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    create function public.acceso_modulo(uuid, text) returns boolean language sql as $$ select true $$;
    create function public.empresa_escritura(uuid, text) returns boolean language sql as
      $$ select $1 = '${owner}' and auth.uid() = '${editor}' $$;
    create function public.empresa_lectura(uuid, text) returns boolean language sql as
      $$ select $1 = '${owner}' and auth.uid() in ('${reader}', '${editor}', '${owner}') $$;
    create table public.cf_proyectos (
      id uuid primary key default gen_random_uuid(), user_id uuid not null,
      codigo text unique not null, nombre text not null
    );
    insert into auth.users values ('${owner}'), ('${editor}'), ('${reader}');
    insert into public.cf_proyectos (id, user_id, codigo, nombre)
      values ('${proyecto}', '${owner}', 'P1', 'Prueba'),
             ('${otroProyecto}', '${owner}', 'P2', 'Otro');
    grant select on public.cf_proyectos to authenticated;
    -- Simula los permisos predeterminados que Supabase concede a tablas nuevas.
    alter default privileges in schema public grant all on tables to anon, authenticated;
  `);
  for (const filename of [
    '20261201000000_cf_aps_copia_proyecto.sql',
    '20261201000001_cf_aparatos_proyecto_read_only.sql',
  ]) {
    await db.exec(await readFile(new URL(`../migrations/${filename}`, import.meta.url), 'utf8'));
  }

  const {
    rows: [permisos],
  } = await db.query(`
    select has_table_privilege('authenticated', 'public.cf_aparatos_proyecto', 'select') as lectura,
           has_table_privilege('authenticated', 'public.cf_aparatos_proyecto',
             'insert, update, delete, truncate, references, trigger') as otros,
           has_table_privilege('anon', 'public.cf_aparatos_proyecto',
             'select, insert, update, delete, truncate, references, trigger') as anonimo
  `);
  assert.deepEqual(permisos, { lectura: true, otros: false, anonimo: false });

  await db.exec('set role authenticated');
  await as(owner);

  // 1) Crear: la copia queda guardada con su procedencia y devuelve revisión.
  const primera = (await save(proyecto)).rows[0].rev;
  assert.ok(primera, 'devuelve revisión');
  assert.deepEqual(await leer(proyecto), [
    { ucaf: '0.75', ucac: '0.75', ud: '2', procedencia: 'norma' },
  ]);

  // 2) Editar (0.75 → 1.00): NO contamina el otro proyecto del mismo dueño.
  aps[0].ucaf = 1;
  aps[0].ucac = 1;
  aps[0].procedencia = 'manual';
  const segunda = (await save(proyecto, primera)).rows[0].rev;
  assert.notEqual(segunda, primera);
  assert.deepEqual(await leer(proyecto), [
    { ucaf: '1', ucac: '1', ud: '2', procedencia: 'manual' },
  ]);
  assert.equal((await leer(otroProyecto)).length, 0);

  // 3) Dos clientes no se pisan: el editor editó contra la revisión vieja → conflicto.
  await as(editor);
  await assert.rejects(save(proyecto, primera), /conflicto_concurrencia/);
  // Con la revisión vigente sí guarda (editor autorizado por empresa_escritura).
  const tercera = (await save(proyecto, segunda)).rows[0].rev;
  assert.notEqual(tercera, segunda);

  // 4) LWW sin revisión (cliente antiguo): pisa y devuelve revisión nueva.
  const cuarta = (await save(proyecto)).rows[0].rev;

  // 5) Lector solo consulta: la función y los permisos de tabla impiden escribir.
  await as(reader);
  await assert.rejects(save(proyecto), /no_autorizado/);
  await assert.rejects(
    db.query('delete from public.cf_aparatos_proyecto where proyecto_id = $1', [proyecto]),
    /permission denied/i,
  );
  await assert.rejects(
    db.query(
      `insert into public.cf_aparatos_proyecto
        (proyecto_id, user_id, client_id, ucaf, ucac, ud) values ($1, $2, 'intruso', '1', '1', '2')`,
      [proyecto, reader],
    ),
    /permission denied/i,
  );
  assert.deepEqual(await leer(proyecto), [
    { ucaf: '1', ucac: '1', ud: '2', procedencia: 'manual' },
  ]);

  // 6) Payload malformado rechazado (sin tocar filas).
  await as(owner);
  await assert.rejects(
    db.query("select public.save_aparatos_proyecto($1, '{}'::jsonb, null)", [proyecto]),
    /payload_malformado/,
  );
  assert.equal((await leer(proyecto)).length, 1);

  // 7) Proyecto inexistente → no_autorizado (jamás crear filas huérfanas).
  await assert.rejects(
    save('99999999-0000-4000-8000-000000000009'),
    /no_autorizado/,
  );
  assert.equal((await leer(proyecto)).length, 1);
  void cuarta;
  console.log('Contratos aparatos por proyecto: crear/editar/aislamiento/revisión/roles OK');
} finally {
  await db.close();
}
