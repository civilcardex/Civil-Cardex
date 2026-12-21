// Contratos del borrado de cuenta + incidencias (migraciones 20261212000001/2,
// 20261214000001 y la edge eliminar-cuenta): app_pagos se conserva ANONIMIZADO
// (user_id null vía SET NULL, nunca CASCADE), preparar_eliminacion_cuenta limpia
// membresías y solo la ejecuta service_role, y app_incidencias es deny-all al
// cliente. H-02: la edge ya NO prepara nada en BD antes de deleteUser — las FK
// reales (SET NULL en app_pagos, CASCADE en suscripciones/membresías) resuelven
// en la misma sentencia del borrado; si el retiro de Storage falla después, las
// rutas quedan en app_eliminacion_pendientes para reintento del operador.
//   · Replay REAL en PGlite de las migraciones (dos veces: idempotencia),
//     con la FK de app_pagos renombrada a propósito (la migración la localiza
//     por pg_constraint, no por el nombre default).
//   · Strings clave de migraciones + edge y ORDEN del flujo (re-auth → listar
//     Storage sin mutar → deleteUser → retirar PDFs → registrar pendiente si
//     falla) leídos del disco (sin servicios), más la idempotencia del reintento
//     (ya_eliminada).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const TITULAR = '10000000-0000-4000-8000-000000000001';
const MIEMBRO = '10000000-0000-4000-8000-000000000002';
const OTRO = '10000000-0000-4000-8000-000000000003';

const leerArchivo = async (relativa) =>
  readFile(new URL(relativa, import.meta.url), 'utf8');

test('migraciones 20261212000001+2: pagos anonimizados que sobreviven, membresías limpias e incidencias deny-all', async () => {
  const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create table auth.users (id uuid primary key);
      insert into auth.users values ('${TITULAR}'), ('${MIEMBRO}'), ('${OTRO}');
      -- Nombre NO default a propósito: la migración debe encontrarla sola.
      create table public.app_pagos (
        id bigint generated always as identity primary key,
        referencia text not null unique,
        user_id uuid not null constraint fk_pagos_usuario_raro
          references auth.users(id) on delete cascade
      );
      create table public.app_suscripciones (
        id bigint generated always as identity primary key,
        user_id uuid not null references auth.users(id) on delete cascade,
        modulo text not null
      );
      create table public.app_suscripciones_miembros (
        id bigint generated always as identity primary key,
        suscripcion_id bigint not null references public.app_suscripciones(id) on delete cascade,
        user_id uuid not null references auth.users(id) on delete cascade
      );
      insert into public.app_pagos (referencia, user_id) values
        ('ref-titular', '${TITULAR}'), ('ref-otro', '${OTRO}');
    `);
    const subTitular = (await db.query(
      "insert into public.app_suscripciones (user_id, modulo) values ($1, 'flow') returning id::text as id",
      [TITULAR],
    )).rows[0].id;
    const subOtro = (await db.query(
      "insert into public.app_suscripciones (user_id, modulo) values ($1, 'manage') returning id::text as id",
      [OTRO],
    )).rows[0].id;
    await db.query(
      'insert into public.app_suscripciones_miembros (suscripcion_id, user_id) values ($1,$2),($3,$4),($3,$5)',
      [subTitular, MIEMBRO, subOtro, TITULAR, MIEMBRO],
    );

    const aplicar = async (filename) =>
      db.exec(await leerArchivo(`../migrations/${filename}`));
    await aplicar('20261212000001_eliminar_cuenta.sql');
    await aplicar('20261212000001_eliminar_cuenta.sql'); // idempotente

    // FK: mismo nombre (reusado), acción SET NULL y columna nullable.
    const fk = (await db.query(
      `select c.conname, c.confdeltype::text as del from pg_constraint c
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
        where c.conrelid = 'public.app_pagos'::regclass and c.contype = 'f'
          and a.attname = 'user_id'`,
    )).rows[0];
    assert.equal(fk.conname, 'fk_pagos_usuario_raro', 'conserva el nombre real localizado');
    assert.equal(fk.del, 'n', 'ON DELETE SET NULL');
    const nullable = (await db.query(
      `select is_nullable from information_schema.columns
        where table_schema = 'public' and table_name = 'app_pagos' and column_name = 'user_id'`,
    )).rows[0].is_nullable;
    assert.equal(nullable, 'YES', 'user_id ya admite null (la fila anonimizada)');
    assert.equal(
      String((await db.query('select public.deployment_schema_version() as v')).rows[0].v),
      '20261212000001',
    );

    // Candado: un cliente NO puede ejecutarla (solo service_role).
    await db.exec('set role authenticated;');
    await assert.rejects(
      db.query('select public.preparar_eliminacion_cuenta($1)', [TITULAR]),
      /permission denied/,
    );
    await db.exec('reset role; set role service_role;');
    await db.query('select public.preparar_eliminacion_cuenta($1)', [TITULAR]);
    await db.exec('reset role;');

    // Pagos: el del titular quedó anonimizado PERO la fila sigue; el ajeno intacto.
    const pagos = (await db.query(
      'select referencia, user_id::text as uid from public.app_pagos order by referencia',
    )).rows;
    assert.deepEqual(
      pagos.map((p) => [p.referencia, p.uid]),
      [
        ['ref-otro', OTRO],
        ['ref-titular', null],
      ],
    );
    // Membresías: fuera el titular como miembro y los miembros de SU suscripción;
    // la fila (suscripción ajena, miembro) sobrevive.
    assert.equal(
      (await db.query('select count(*)::int as n from public.app_suscripciones_miembros')).rows[0].n,
      1,
    );
    assert.equal(
      (await db.query('select count(*)::int as n from public.app_suscripciones_miembros where user_id = $1', [TITULAR])).rows[0].n,
      0,
    );

    // Y si aun así se borra el usuario: el CASCADE ya no se lleva el pago.
    await db.query('delete from auth.users where id = $1', [TITULAR]);
    assert.equal(
      (await db.query("select count(*)::int as n from public.app_pagos where referencia = 'ref-titular'")).rows[0].n,
      1,
      'el pago sobrevive anonimizado al deleteUser',
    );
    // H-02: el deleteUser por sí solo ya arrastra la suscripción por CASCADE
    // (la edge no necesita preparación previa de membresías).
    assert.equal(
      (await db.query('select count(*)::int as n from public.app_suscripciones where user_id = $1', [TITULAR])).rows[0].n,
      0,
      'la suscripción del titular cae por CASCADE al borrar el usuario',
    );

    // ── 20261212000002: incidencias ──────────────────────────────────────────
    await aplicar('20261212000002_incidencias.sql');
    await aplicar('20261212000002_incidencias.sql'); // idempotente
    assert.equal(
      String((await db.query('select public.deployment_schema_version() as v')).rows[0].v),
      '20261212000002',
    );
    const inc = (await db.query(
      `insert into public.app_incidencias (inicio, modulos, registrada_por)
       values (now() - interval '80 hours', array['flow'], $1)
       returning estado, credito_aplicado, (creada_en is not null) as tiene_creada`,
      [OTRO],
    )).rows[0];
    assert.equal(inc.estado, 'abierta', 'default del registro manual');
    assert.equal(inc.credito_aplicado, false);
    assert.equal(inc.tiene_creada, true);
    await assert.rejects(
      db.query("insert into public.app_incidencias (inicio, estado) values (now(), 'inventada')"),
      /check constraint/,
    );
    // Deny-all al cliente: sin grant ni policies, authenticated no lee nada.
    await db.exec('set role authenticated;');
    await assert.rejects(db.query('select * from public.app_incidencias'), /permission denied/);
    await db.exec('reset role;');
    // registrada_por SET NULL: borrar al registrador conserva el registro.
    await db.query('delete from auth.users where id = $1', [OTRO]);
    const trasBorrar = (await db.query(
      'select registrada_por::text as reg, user_id::text as uid from public.app_incidencias, public.app_pagos where referencia = \'ref-otro\'',
    )).rows[0];
    assert.equal(trasBorrar.reg, null);
    assert.equal(trasBorrar.uid, null, 'el pago del otro también queda anonimizado');
    // Y la suscripción del otro cayó por CASCADE con su dueño (con ella, la
    // membresía superviviente de MIEMBRO en subOtro).
    assert.equal(
      (await db.query('select count(*)::int as n from public.app_suscripciones_miembros')).rows[0].n,
      0,
      'borrar al titular arrastra su suscripción y las membresías por CASCADE',
    );

    // ── 20261214000001: limpiezas de Storage pendientes (H-02) ───────────────
    await aplicar('20261214000001_eliminacion_pendientes.sql');
    await aplicar('20261214000001_eliminacion_pendientes.sql'); // idempotente
    assert.equal(
      String((await db.query('select public.deployment_schema_version() as v')).rows[0].v),
      '20261214000001',
    );
    // usuario_id sin FK: se inserta con un uid ya borrado (o inexistente) sin fallar.
    const pend = (await db.query(
      `insert into public.app_eliminacion_pendientes (usuario_id, rutas, detalle)
       values ($1, array['${TITULAR}/proy/501.pdf'], 'storage remove: boom')
       returning estado, intentos, (creada_en is not null) as tiene_creada, rutas[1] as ruta1`,
      [TITULAR],
    )).rows[0];
    assert.equal(pend.estado, 'pendiente', 'default del registro de reintento');
    assert.equal(pend.intentos, 0);
    assert.equal(pend.tiene_creada, true);
    assert.equal(pend.ruta1, `${TITULAR}/proy/501.pdf`);
    await assert.rejects(
      db.query("insert into public.app_eliminacion_pendientes (usuario_id, estado) values ($1, 'inventada')", [TITULAR]),
      /check constraint/,
    );
    // Deny-all al cliente: sin grant ni policies, authenticated no lee ni escribe.
    await db.exec('set role authenticated;');
    await assert.rejects(db.query('select * from public.app_eliminacion_pendientes'), /permission denied/);
    await db.exec('reset role;');
    // La fila sobrevive a cualquier borrado de usuario posterior: es del operador.
    await db.query('delete from auth.users where id = $1', [MIEMBRO]);
    assert.equal(
      (await db.query('select count(*)::int as n from public.app_eliminacion_pendientes')).rows[0].n,
      1,
      'el pendiente persiste para reintento aunque el usuario ya no exista',
    );
  } finally {
    await db.close();
  }
});

test('edge eliminar-cuenta: contrato de errores, orden del flujo y config.toml', async () => {
  const [edge, mig1, mig2, mig3, config] = await Promise.all([
    leerArchivo('../functions/eliminar-cuenta/index.ts'),
    leerArchivo('../migrations/20261212000001_eliminar_cuenta.sql'),
    leerArchivo('../migrations/20261212000002_incidencias.sql'),
    leerArchivo('../migrations/20261214000001_eliminacion_pendientes.sql'),
    leerArchivo('../config.toml'),
  ]);

  // Migración 1: FK SET NULL + nullable, RPC + grants, versión propia del gate.
  for (const esperado of [
    'on delete set null',
    'drop not null',
    'preparar_eliminacion_cuenta(p_uid uuid)',
    'revoke all on function public.preparar_eliminacion_cuenta(uuid) from public, anon, authenticated',
    'grant execute on function public.preparar_eliminacion_cuenta(uuid) to service_role',
    '20261212000001::bigint',
  ]) {
    assert.ok(mig1.includes(esperado), `migración 1 sin: ${esperado}`);
  }
  // Migración 2: tabla deny-all con el CHECK del contrato y su versión.
  for (const esperado of [
    'create table if not exists public.app_incidencias',
    "estado in ('abierta', 'cerrada', 'acreditada')",
    'registrada_por uuid references auth.users(id) on delete set null',
    'enable row level security',
    'revoke all on public.app_incidencias from anon, authenticated',
    'grant all on public.app_incidencias to service_role',
    '20261212000002::bigint',
  ]) {
    assert.ok(mig2.includes(esperado), `migración 2 sin: ${esperado}`);
  }
  // Migración 3 (H-02): pendientes deny-all; usuario_id SIN FK (se inserta tras
  // borrar al usuario) y su versión del gate.
  for (const esperado of [
    'create table if not exists public.app_eliminacion_pendientes',
    "estado in ('pendiente', 'completada', 'descartada')",
    'usuario_id uuid not null',
    'enable row level security',
    'revoke all on public.app_eliminacion_pendientes from anon, authenticated',
    'grant all on public.app_eliminacion_pendientes to service_role',
    '20261214000001::bigint',
  ]) {
    assert.ok(mig3.includes(esperado), `migración 3 sin: ${esperado}`);
  }
  assert.ok(
    !/usuario_id uuid[^,]*references auth\.users/.test(mig3),
    'usuario_id no debe llevar FK a auth.users (el usuario ya fue borrado)',
  );

  // Edge: todos los errores del contrato y las piezas del flujo.
  for (const esperado of [
    'metodo_no_permitido',
    'no_autenticado',
    'parametros_invalidos',
    'correo_no_coincide',
    'credenciales_invalidas',
    'error_interno',
    'ya_eliminada',
    'getUserById',
    'signInWithPassword',
    "'plan_pdfs'",
    "'app_eliminacion_pendientes'",
    'registrarPendiente',
    'anotarPendiente',
    'cerrarPendiente',
    'retirarPdfs',
    'deleteUser',
  ]) {
    assert.ok(edge.includes(esperado), `edge sin: ${esperado}`);
  }
  // La edge ya no llama al RPC de preparación: las FK SET NULL/CASCADE lo resuelven.
  assert.ok(
    !edge.includes("rpc('preparar_eliminacion_cuenta'"),
    'la edge no debe preparar (anonimizar/borrar) antes de deleteUser',
  );

  // Cuerpo del handler: ahí el orden del texto SÍ es el orden de ejecución
  // (los helpers se declaran antes pero no corren hasta ser llamados).
  const cuerpo = edge.slice(edge.indexOf('Deno.serve'));
  // H-5/H-10: re-autenticar → listar → registrar durable → retirar en lotes →
  // borrar auth → barrido/cierre. Storage se trata ANTES de deleteUser.
  const orden = [
    cuerpo.indexOf('signInWithPassword'),
    cuerpo.indexOf('await recogerRutasArchivos(admin'),
    cuerpo.indexOf('await registrarPendiente('),
    cuerpo.indexOf('await retirarPdfs('),
    cuerpo.indexOf('admin.auth.admin.deleteUser'),
    cuerpo.indexOf('await cerrarPendiente('),
  ];
  assert.ok(orden.every((i) => i >= 0), 'faltan piezas del flujo');
  assert.deepEqual(
    orden,
    [...orden].sort((a, b) => a - b),
    'orden reauth→list→registro durable→retiro→deleteUser→cierre',
  );

  // Fallo del listado: 500 antes de registrar o retirar (cuenta intacta).
  const entreListadoYRegistro = cuerpo.slice(
    cuerpo.indexOf('await recogerRutasArchivos(admin'),
    cuerpo.indexOf('await registrarPendiente('),
  );
  assert.ok(entreListadoYRegistro.includes('error_interno'), 'el fallo de listado aborta con 500');
  assert.ok(!entreListadoYRegistro.includes('retirarPdfs'), 'sin retiro si el listado falla');

  // Fallo del registro durable: no se retira nada (sin constancia no hay borrado).
  const entreRegistroYRetiro = cuerpo.slice(
    cuerpo.indexOf('await registrarPendiente('),
    cuerpo.indexOf('await retirarPdfs('),
  );
  assert.match(entreRegistroYRetiro, /pendienteId === null/);
  assert.match(entreRegistroYRetiro, /error_interno/);

  // Fallo de un lote: 500 ANTES de deleteUser (cuenta intacta, pendiente anotado).
  const entreRetiroYBorrado = cuerpo.slice(
    cuerpo.indexOf('await retirarPdfs('),
    cuerpo.indexOf('admin.auth.admin.deleteUser'),
  );
  assert.match(entreRetiroYBorrado, /if \(falloRetiro\)/);
  assert.match(entreRetiroYBorrado, /error_interno/);

  // Fallo de deleteUser: el pendiente se anota y NO se cierra.
  const trasBorrado = cuerpo.slice(cuerpo.indexOf('admin.auth.admin.deleteUser'));
  const ramaFalloBorrado = trasBorrado.slice(
    trasBorrado.indexOf('if (errDel && !esUsuarioNoEncontrado(errDel))'),
    trasBorrado.indexOf('// 7 ·'),
  );
  assert.match(ramaFalloBorrado, /anotarPendiente/);
  assert.match(ramaFalloBorrado, /error_interno/);
  assert.ok(!ramaFalloBorrado.includes('cerrarPendiente'), 'no se cierra si el borrado de auth falla');

  // H-10: retiro en lotes de ≤1000, nunca la lista entera en un request.
  const lote = Number((/const LOTE_RETIRO = (\d+)/.exec(edge) ?? [])[1]);
  assert.ok(lote > 0 && lote <= 1000, `lote fuera del límite de Storage: ${lote}`);
  const helperRetiro = edge.slice(edge.indexOf('async function retirarPdfs'), edge.indexOf('Deno.serve'));
  assert.ok(helperRetiro.includes('rutas.slice(i, i + LOTE_RETIRO)'), 'cada request lleva ≤ LOTE_RETIRO');
  assert.ok(helperRetiro.includes('i += LOTE_RETIRO'), 'recorre TODAS las rutas en lotes');
  assert.ok(helperRetiro.includes('.remove(lote)'), 'remove recibe el lote');
  assert.ok(
    helperRetiro.includes('fallo ? rutas.slice(i) : rutas.slice(i + lote.length)'),
    'solo lo NO retirado queda pendiente',
  );
  assert.ok(!/\.remove\(\s*rutas(Finales)?\s*\)/.test(edge), 'nunca la lista completa en un remove');

  // El listado PROPAGA el error (nada de degradar a «lo juntado hasta ahí»).
  const helperListado = edge.slice(
    edge.indexOf('async function recogerRutasArchivos'),
    edge.indexOf('async function registrarPendiente'),
  );
  assert.ok(helperListado.includes('throw new Error'), 'recogerRutasArchivos debe lanzar ante error de list()');
  // Idempotencia: deleteUser «no encontrado» se trata como éxito y el reintento
  // con la cuenta ya borrada responde ya_eliminada (no un error opaco).
  assert.ok(edge.includes('esUsuarioNoEncontrado(errDel)'), 'deleteUser no-encontrado = éxito idempotente');
  assert.ok(
    edge.includes("ya_eliminada: true"),
    'el reintento sin cuenta responde { ok: true, ya_eliminada: true }',
  );
  // Nada de correo/contraseña en los logs.
  for (const linea of edge.split('\n')) {
    if (!linea.includes('console.')) continue;
    assert.ok(!linea.includes('password'), `log con contraseña: ${linea.trim()}`);
    assert.ok(!/\bemail\b/.test(linea), `log con correo: ${linea.trim()}`);
  }

  // config.toml: verify_jwt explícito para la función nueva.
  assert.match(config, /\[functions\.eliminar-cuenta\]\s*\nverify_jwt = true/);
});

// ── Prueba de comportamiento del retiro por lotes (H-10), sin Storage real ──
// Se extrae del disco SOLO el helper retirarPdfs, se transpila con TypeScript
// (devDependency ya instalada) y se ejecuta contra un admin falso: así el caso
// «>1000 objetos» y el «fallo a mitad de secuencia» se prueban de verdad, no
// por texto.

/** Carga `retirarPdfs` desde el índice edge con `anotarPendiente` simulado. */
async function cargarRetirarPdfs(anotarPendiente) {
  const ts = createRequire(import.meta.url)('typescript');
  const edge = await leerArchivo('../functions/eliminar-cuenta/index.ts');
  const fuente = edge.slice(edge.indexOf('async function retirarPdfs'), edge.indexOf('Deno.serve('));
  const js = ts.transpileModule(fuente, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const lote = Number((/const LOTE_RETIRO = (\d+)/.exec(edge) ?? [])[1]);
  // eslint-disable-next-line no-new-func -- ejecuta el helper REAL del edge contra mocks
  return new Function(
    'BUCKET_PDFS',
    'LOTE_RETIRO',
    'anotarPendiente',
    `${js}\nreturn retirarPdfs;`,
  )('plan_pdfs', lote, anotarPendiente);
}

/** Admin falso: espía los lotes enviados a `remove`; `fallarEn`/`lanzarEn` hacen fallar ese lote n. */
function adminConLotes({ fallarEn = 0, lanzarEn = 0 } = {}) {
  const lotes = [];
  const admin = {
    storage: {
      from: (bucket) => ({
        remove: async (lote) => {
          lotes.push({ bucket, rutas: [...lote] });
          if (lotes.length === lanzarEn) throw new Error('red caída');
          if (lotes.length === fallarEn) return { error: { message: `boom lote ${lotes.length}` } };
          return { error: null };
        },
      }),
    },
  };
  return { admin, lotes };
}

test('edge eliminar-cuenta: retiro en lotes de ≤1000 y pendiente exacto si falla a mitad', async () => {
  const rutas = Array.from({ length: 2500 }, (_, i) => `uid-1/proy/${i}.pdf`);

  // Camino feliz: 3 requests (1000/1000/500), en orden, y el pendiente acaba vacío.
  {
    const anotaciones = [];
    const retirarPdfs = await cargarRetirarPdfs(async (...args) => anotaciones.push(args));
    const { admin, lotes } = adminConLotes();
    assert.equal(await retirarPdfs(admin, rutas, 7), null);
    assert.deepEqual(lotes.map((l) => l.rutas.length), [1000, 1000, 500]);
    assert.deepEqual(lotes.flatMap((l) => l.rutas), rutas, 'retira TODAS las rutas, sin repetir');
    assert.ok(lotes.every((l) => l.bucket === 'plan_pdfs'));
    assert.deepEqual(anotaciones.map((a) => a[2].length), [1500, 500, 0], 'solo queda lo pendiente');
    assert.ok(anotaciones.every((a) => a[1] === 7), 'anota en la misma fila durable');
  }

  // Fallo del segundo lote: se detiene y quedan pendientes el lote fallido y los siguientes.
  {
    const anotaciones = [];
    const retirarPdfs = await cargarRetirarPdfs(async (...args) => anotaciones.push(args));
    const { admin, lotes } = adminConLotes({ fallarEn: 2 });
    assert.equal(await retirarPdfs(admin, rutas, 7), 'boom lote 2');
    assert.equal(lotes.length, 2, 'no sigue retirando tras el fallo');
    assert.deepEqual(anotaciones.at(-1)[2], rutas.slice(1000), 'lote 2 y 3 quedan pendientes');
  }

  // Excepción de red en el primer lote: mismo tratamiento que un error devuelto.
  {
    const anotaciones = [];
    const retirarPdfs = await cargarRetirarPdfs(async (...args) => anotaciones.push(args));
    const { admin } = adminConLotes({ lanzarEn: 1 });
    assert.equal(await retirarPdfs(admin, rutas, 7), 'red caída');
    assert.deepEqual(anotaciones.at(-1)[2], rutas, 'nada retirado = todo pendiente');
  }

  // Sin fila durable (null): retira igual en lotes y no anota.
  {
    const anotaciones = [];
    const retirarPdfs = await cargarRetirarPdfs(async (...args) => anotaciones.push(args));
    const { admin, lotes } = adminConLotes();
    assert.equal(await retirarPdfs(admin, rutas, null), null);
    assert.equal(lotes.length, 3);
    assert.equal(anotaciones.length, 0);
  }
});
