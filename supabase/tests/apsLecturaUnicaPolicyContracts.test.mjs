// Contrato de la LECTURA ÚNICA de cf_aparatos_proyecto (20261207000001): una sola policy
// SELECT permissive para authenticated, dueño y miembros con asiento leen, extraño no, y la
// escritura sigue pasando por save_aparatos_proyecto. Replay REAL en PGlite de la migración
// de la tabla (20261201000000) + la nueva, con drift simulado (policy propietario creada a
// mano como llegó a estar en la BD viva). Base desechable, sin servicios.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
const db = new PGlite();
const owner = '10000000-0000-4000-8000-000000000001';
const reader = '10000000-0000-4000-8000-000000000003';
const ajeno = '10000000-0000-4000-8000-000000000009';
const proyecto = '20000000-0000-4000-8000-000000000001';
const aplicar = async (filename) =>
  db.exec(await readFile(new URL(`../migrations/${filename}`, import.meta.url), 'utf8'));

const como = (id) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
const policies = async () =>
  (
    await db.query(
      `select policyname, cmd from pg_policies
       where schemaname = 'public' and tablename = 'cf_aparatos_proyecto' order by policyname`,
    )
  ).rows;

test('replay 20261201000000 + drift + 20261207000001 deja UNA policy SELECT y lectura correcta', async () => {
  // Esqueleto mínimo (auth + funciones que la migración de la tabla espera).
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users(id uuid primary key);
    insert into auth.users (id)
      values ('${owner}'), ('${reader}'), ('${ajeno}');
    create function auth.uid() returns uuid stable language sql as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    create function public.acceso_modulo(uuid, text) returns boolean language sql as $$ select true $$;
    create function public.empresa_lectura(uuid, text) returns boolean language sql as
      $$ select $1 = '10000000-0000-4000-8000-000000000001'
           and auth.uid() in ('10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003') $$;
    create function public.empresa_escritura(uuid, text) returns boolean language sql as
      $$ select $1 = '10000000-0000-4000-8000-000000000001' and auth.uid() = '10000000-0000-4000-8000-000000000001' $$;
    create schema storage;
    grant usage on schema storage to authenticated;
    -- Stub mínimo: save_aparatos_proyecto resuelve el dueño del proyecto aquí y la tabla lo
    -- referencia (el replay de cf_proyectos completo no aporta a este contrato).
    create table public.cf_proyectos(id uuid primary key, user_id uuid not null);
    insert into public.cf_proyectos (id, user_id) values ('${proyecto}', '${owner}');
  `);

  await aplicar('20261201000000_cf_aps_copia_proyecto.sql');
  // DRIFT tal como llegó a estar en la BD viva: una policy de dueño creada a mano ENCIMA de la
  // del repo (dos permissive SELECT para authenticated — el estado que el linter reportó).
  await db.exec(`
    create policy cf_aparatos_proyecto_propietario on public.cf_aparatos_proyecto
      for select to authenticated using (auth.uid() = user_id);
  `);
  await aplicar('20261207000001_cf_aps_lectura_una_policy.sql');

  // UNA sola policy SELECT (el duplicado con drift desapareció) y sigue habiendo una por cmd.
  const p = await policies();
  const selects = p.filter((x) => x.cmd === 'SELECT');
  assert.deepEqual(
    selects.map((x) => x.policyname),
    ['cf_aparatos_proyecto_lectura_empresa'],
  );
  const qual = (
    await db.query(
      `select qual from pg_policies where tablename = 'cf_aparatos_proyecto'
        and policyname = 'cf_aparatos_proyecto_lectura_empresa'`,
    )
  ).rows[0].qual;
  assert.match(qual, /\(\s*select\s+auth\.uid\(\)/i, 'auth.uid() debe ir en InitPlan');

  // Fila del dueño para probar lectura (como postgres: superusuario, sin RLS).
  await db.query(
    `insert into public.cf_aparatos_proyecto
       (proyecto_id, user_id, client_id, s, n, g, ucaf, ucac, ud, pmin, pmax, qg, ctrl, blk_ud, procedencia)
     values ($1, $2, 'lvro', 'L', 'Lavadero', 'h', 1, 1, 2, 0, 0, 0, '', false, 'norma')`,
    [proyecto, owner],
  );

  // Las policies valen para authenticated: sin esto, postgres (superusuario) las bypassa.
  await db.exec(`
    grant select on public.cf_aparatos_proyecto to authenticated; -- en Supabase lo hace la plataforma
    set role authenticated;
  `);
  await como(owner);
  assert.equal(
    (await db.query('select count(*)::int as c from public.cf_aparatos_proyecto')).rows[0].c,
    1,
    'el dueño lee lo suyo',
  );
  await como(reader);
  assert.equal(
    (await db.query('select count(*)::int as c from public.cf_aparatos_proyecto')).rows[0].c,
    1,
    'el miembro con asiento lee (empresa_lectura)',
  );
  await como(ajeno);
  assert.equal(
    (await db.query('select count(*)::int as c from public.cf_aparatos_proyecto')).rows[0].c,
    0,
    'un extraño no ve nada',
  );

  // La escritura sigue por RPC (SECURITY DEFINER): como dueño guarda y la fila se reemplaza.
  await como(owner);
  const rev = await db.query('select public.save_aparatos_proyecto($1, $2, null) as r', [
    proyecto,
    JSON.stringify([
      {
        client_id: 'inod',
        s: 'Inodoro',
        n: 'Inodoro',
        g: 'h',
        ucaf: 0,
        ucac: 0,
        ud: 4,
        pmin: 0,
        pmax: 0,
        qg: 0,
        ctrl: '',
        blk_ud: false,
        procedencia: 'norma',
      },
    ]),
  ]);
  assert.ok(rev.rows[0].r != null, 'la RPC devuelve revisión');
  const ids = (
    await db.query(
      'select client_id from public.cf_aparatos_proyecto where proyecto_id = $1 order by client_id',
      [proyecto],
    )
  ).rows.map((r) => r.client_id);
  assert.deepEqual(ids, ['inod'], 'la RPC reemplaza la colección (la fila lvro fue sustituida)');

  // El gate avanza.
  const version = await db.query('select public.deployment_schema_version() as v');
  assert.equal(String(version.rows[0].v), '20261207000001');
});
