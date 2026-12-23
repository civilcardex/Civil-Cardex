// Contratos del borrado de cuenta + incidencias (migraciones 20261212000001/2,
// 20261214000001 y la edge eliminar-cuenta): app_pagos se conserva ANONIMIZADO
// (user_id null vía SET NULL, nunca CASCADE), preparar_eliminacion_cuenta limpia
// membresías y solo la ejecuta service_role, y app_incidencias es deny-all al
// cliente. H-02: la edge no prepara nada en BD antes de deleteUser (las FK
// reales resuelven en la misma sentencia), pero como Supabase no borra una
// cuenta dueña de objetos en Storage, retira primero los PDFs con UNA fila
// durable que cada reintento reconcilia; si deleteUser falla, la fila queda con
// «auth pendiente» y el siguiente intento la retoma.
//   · Replay REAL en PGlite de las migraciones (dos veces: idempotencia),
//     con la FK de app_pagos renombrada a propósito (la migración la localiza
//     por pg_constraint, no por el nombre default).
//   · Strings clave de migraciones + edge y ORDEN del flujo (re-auth → listar
//     Storage sin mutar → reconciliar/registrar durable → retirar PDFs →
//     deleteUser con reintentos → limpieza/cierre) leídos del disco (sin
//     servicios), más la idempotencia del reintento (ya_eliminada).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const TITULAR = '10000000-0000-4000-8000-000000000001';
const MIEMBRO = '10000000-0000-4000-8000-000000000002';
const OTRO = '10000000-0000-4000-8000-000000000003';

const leerArchivo = async (relativa) =>
  readFile(new URL(relativa, import.meta.url), 'utf8');

/** Archivos de la edge eliminar-cuenta en orden de contrato: Storage → pendientes → handler →
 *  autenticación → orquestación. El texto combinado sirve para las comprobaciones de texto. */
const FUENTES_EDGE = [
  'storageCleanup.ts',
  'pendingDeletion.ts',
  'index.ts',
  'authentication.ts',
  'deleteAccount.ts',
];
const leerEdge = async () =>
  (
    await Promise.all(
      FUENTES_EDGE.map((archivo) => leerArchivo(`../functions/eliminar-cuenta/${archivo}`)),
    )
  ).join('\n');

test('migraciones 20261212000001+2: pagos anonimizados que sobreviven, membresías limpias e incidencias deny-all', async (t) => {
  let PGlite;
  try {
    ({ PGlite } = createRequire(import.meta.url)('@electric-sql/pglite'));
  } catch {
    t.skip('@electric-sql/pglite no está instalado: el replay de migraciones no corre aquí');
    return;
  }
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

    // ── 20261222000001: eliminación recuperable (ronda 1, H-1/H-12) ─────────────
    await aplicar('20261222000001_eliminacion_recuperable.sql');
    await aplicar('20261222000001_eliminacion_recuperable.sql'); // idempotente
    assert.equal(
      String((await db.query('select public.deployment_schema_version() as v')).rows[0].v),
      '20261222000001',
    );
    for (const estado of ['en_curso', 'auth_pendiente']) {
      const fila = (
        await db.query(
          'insert into public.app_eliminacion_pendientes (usuario_id, estado) values ($1, $2) returning estado',
          [TITULAR, estado],
        )
      ).rows[0];
      assert.equal(fila.estado, estado, `estado ${estado} aceptado`);
    }
    await assert.rejects(
      db.query("insert into public.app_eliminacion_pendientes (usuario_id, estado) values ($1, 'inventado')", [TITULAR]),
      /check constraint/,
    );
    await db.exec('set role authenticated;');
    await assert.rejects(db.query('select * from public.app_eliminacion_pendientes'), /permission denied/);
    await db.exec('reset role;');
  } finally {
    await db.close();
  }
});

test('edge eliminar-cuenta: contrato de errores, orden del flujo y config.toml', async () => {
  const [edge, mig1, mig2, mig3, mig4, config] = await Promise.all([
    leerEdge(),
    leerArchivo('../migrations/20261212000001_eliminar_cuenta.sql'),
    leerArchivo('../migrations/20261212000002_incidencias.sql'),
    leerArchivo('../migrations/20261214000001_eliminacion_pendientes.sql'),
    leerArchivo('../migrations/20261222000001_eliminacion_recuperable.sql'),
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
  // Migración 4 (ronda 1): estados de seguimiento recuperable + versión del gate.
  for (const esperado of [
    'app_eliminacion_pendientes_estado_check',
    "estado in ('pendiente', 'en_curso', 'auth_pendiente', 'completada', 'descartada')",
    '20261222000001::bigint',
  ]) {
    assert.ok(mig4.includes(esperado), `migración 4 sin: ${esperado}`);
  }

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
    'reconciliarPendientes',
    'registrarPendiente',
    'anotarPendiente',
    'cerrarPendiente',
    'retirarPdfs',
    'borrarUsuario',
    'limpiarTrasBorrado',
    'deleteUser',
    'ESTADOS_ABIERTOS',
    'en_curso',
    'auth_pendiente',
    'marcarAuthPendiente',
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
  // H-02/H-5/H-10: re-autenticar → listar → reconciliar/registrar durable →
  // retirar en lotes → borrar auth (con reintentos) → limpieza/cierre.
  // Storage se trata ANTES de deleteUser porque Supabase no borra una cuenta
  // dueña de objetos; la fila durable se reconcilia en cada reintento.
  const orden = [
    cuerpo.indexOf('signInWithPassword'),
    cuerpo.indexOf('await recogerRutasArchivos(admin'),
    cuerpo.indexOf('await reconciliarPendientes('),
    cuerpo.indexOf('await registrarPendiente('),
    cuerpo.indexOf('await retirarPdfs('),
    cuerpo.indexOf('await borrarUsuario('),
    cuerpo.indexOf('await limpiarTrasBorrado(admin, user.id)'),
  ];
  assert.ok(orden.every((i) => i >= 0), 'faltan piezas del flujo');
  assert.deepEqual(
    orden,
    [...orden].sort((a, b) => a - b),
    'orden reauth→list→reconciliación→registro durable→retiro→deleteUser→limpieza',
  );

  // Fallo del listado: 500 antes de reconciliar/registrar o retirar (cuenta
  // intacta). El tramo se corta en `await reconciliarPendientes(` para que la
  // aserción cubra SOLO listado→reconciliación (H-15).
  const entreListadoYRegistro = cuerpo.slice(
    cuerpo.indexOf('await recogerRutasArchivos(admin'),
    cuerpo.indexOf('await reconciliarPendientes('),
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
  // El límite es `await borrarUsuario(`: el handler ya no llama a deleteUser
  // directamente (vive en el helper), así el tramo se comprueba de verdad (H-16).
  const entreRetiroYBorrado = cuerpo.slice(
    cuerpo.indexOf('await retirarPdfs('),
    cuerpo.indexOf('await borrarUsuario('),
  );
  assert.match(entreRetiroYBorrado, /if \(falloRetiro\)/);
  assert.match(entreRetiroYBorrado, /error_interno/);

  // Fallo de deleteUser (tras sus reintentos): el pendiente se anota con
  // «auth pendiente» y NO se cierra, para que el siguiente intento lo retome.
  const trasBorrado = cuerpo.slice(cuerpo.indexOf('await borrarUsuario('));
  const ramaFalloBorrado = trasBorrado.slice(
    trasBorrado.indexOf('if (falloAuth)'),
    trasBorrado.indexOf('// 7 ·'),
  );
  assert.match(ramaFalloBorrado, /marcarAuthPendiente/);
  assert.match(ramaFalloBorrado, /auth pendiente/);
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
  assert.ok(
    edge.includes('esUsuarioNoEncontrado(error)'),
    'deleteUser no-encontrado = éxito idempotente',
  );
  assert.match(edge, /const INTENTOS_AUTH = (\d+)/, 'el borrado de Auth se reintenta');
  assert.ok(
    edge.includes("ya_eliminada: true"),
    'el reintento sin cuenta responde { ok: true, ya_eliminada: true }',
  );
  // Ese reintento TAMBIÉN reconcilia la limpieza pendiente antes de salir.
  assert.match(
    edge,
    /limpiarTrasBorrado\(admin, sub\);\s*\n\s*return json\(\{ ok: true, ya_eliminada: true \}/,
    'el reintento ya_eliminada retoma la limpieza durable',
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
  const edge = await leerArchivo('../functions/eliminar-cuenta/storageCleanup.ts');
  const fuente = edge.slice(edge.indexOf('async function retirarPdfs'));
  const js = ts.transpileModule(fuente, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const lote = Number((/const LOTE_RETIRO = (\d+)/.exec(edge) ?? [])[1]);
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

// ── Comportamiento de la reconciliación y de los reintentos de Auth ─────────
// Igual que con retirarPdfs: se extrae SOLO el helper real del edge, se
// transpila y se ejecuta contra un admin falso (sin Supabase ni red).

/** Carga un helper del edge desde `async function <nombre>` hasta el siguiente
 *  marcador, con las constantes/dependencias que espera en el ámbito. */
async function cargarHelper(nombre, siguiente, dependencias) {
  const ts = createRequire(import.meta.url)('typescript');
  const fuentes = await Promise.all(
    FUENTES_EDGE.map((archivo) => leerArchivo(`../functions/eliminar-cuenta/${archivo}`)),
  );
  const fuente = fuentes.find((texto) => texto.includes(`async function ${nombre}`));
  assert.ok(fuente, `no está ${nombre} en el edge`);
  const inicio = fuente.indexOf(`async function ${nombre}`);
  let fin = fuente.indexOf(siguiente, inicio);
  if (fin > inicio) {
    // Si `siguiente` es una función exportada, no arrastrar su `export` al fragmento.
    const antes = fuente.slice(inicio, fin);
    const ultimoExport = antes.lastIndexOf('export ');
    if (ultimoExport !== -1 && antes.slice(ultimoExport + 7).trim() === '') {
      fin = inicio + ultimoExport;
    }
  } else {
    // El marcador puede vivir en otro archivo: cortar antes de la próxima declaración exportada.
    const corte = fuente.slice(inicio).search(/\nexport /);
    fin = corte === -1 ? fuente.length : inicio + corte;
  }
  assert.ok(fin > inicio, `no está ${siguiente} tras ${nombre}`);
  const js = ts.transpileModule(fuente.slice(inicio, fin), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const nombres = Object.keys(dependencias);
  return new Function(...nombres, `${js}\nreturn ${nombre};`)(...Object.values(dependencias));
}

/** Admin falso para las filas de app_eliminacion_pendientes: los builders encadenados
 *  (select/eq/in/order e insert/update) mutan `filas` como la tabla real y el `await`
 *  de un builder resuelve `{ data, error }` (PostgREST). */
function adminPendientes(filas) {
  const coincide = (fila, filtros) =>
    filtros.every(({ col, tipo, valor }) =>
      tipo === 'in' ? (valor ?? []).includes(fila[col]) : fila[col] === valor,
    );
  function etapa(op, valores) {
    const filtros = [];
    const b = {
      eq(col, valor) {
        filtros.push({ col, tipo: 'eq', valor });
        return b;
      },
      in(col, valor) {
        filtros.push({ col, tipo: 'in', valor });
        return b;
      },
      order() {
        return b;
      },
      select() {
        return b;
      },
      single: async () => ({ data: filas.at(-1), error: null }),
      then(resolve) {
        const base = filas.filter((fila) => coincide(fila, filtros));
        if (op === 'update') base.forEach((fila) => Object.assign(fila, valores));
        resolve({ data: base.map((fila) => ({ ...fila })), error: null });
      },
    };
    return b;
  }
  return {
    from: () => ({
      select: () => etapa('select'),
      update: (valores) => etapa('update', valores),
      insert: (val) => ({
        select: () => ({
          single: async () => {
            const fila = {
              id: (filas.at(-1)?.id ?? 0) + 1,
              rutas: [],
              intentos: 0,
              estado: 'pendiente',
              actualizada_en: new Date().toISOString(),
              ...val,
            };
            filas.push(fila);
            return { data: { ...fila }, error: null };
          },
        }),
      }),
    }),
  };
}


test('edge eliminar-cuenta: el reintento fusiona los pendientes previos en UNA fila', async () => {
  const filas = [
    { id: 7, usuario_id: 'u', bucket: 'plan_pdfs', estado: 'pendiente', rutas: ['u/1.pdf', 'u/2.pdf'], intentos: 1 },
    { id: 9, usuario_id: 'u', bucket: 'plan_pdfs', estado: 'pendiente', rutas: ['u/2.pdf', 'u/3.pdf'], intentos: 0 },
  ];
  const admin = adminPendientes(filas);
  const reconciliarPendientes = await cargarHelper(
    'reconciliarPendientes',
    'async function registrarPendiente',
    {
      TABLA_PENDIENTES: 'app_eliminacion_pendientes',
      BUCKET_PDFS: 'plan_pdfs',
      ESTADOS_ABIERTOS: ['pendiente', 'en_curso', 'auth_pendiente'],
      admin,
    },
  );

  const trabajo = await reconciliarPendientes(admin, 'u');
  assert.deepEqual(trabajo, { id: 7, rutas: ['u/1.pdf', 'u/2.pdf', 'u/3.pdf'] }, 'une sin repetir');
  assert.equal(filas[0].intentos, 2, 'la fila activa suma un intento');
  assert.equal(filas[1].estado, 'descartada', 'la duplicada se descarta, no queda huérfana');
  assert.deepEqual(filas[1].rutas, [], 'la duplicada ya no repite rutas');

  // Sin pendientes: null (no crea filas).
  assert.equal(await reconciliarPendientes(adminPendientes([]), 'u'), null);
});

test('edge eliminar-cuenta: reconciliarPendientes reintenta si otro request cambió la fila (CAS)', async () => {
  const filas = [
    {
      id: 7, usuario_id: 'u', bucket: 'plan_pdfs', estado: 'pendiente',
      rutas: ['u/1.pdf'], intentos: 0, actualizada_en: 't0',
    },
  ];
  const base = adminPendientes(filas);
  let updates = 0;
  const admin = {
    from: (tabla) => {
      const real = base.from(tabla);
      return {
        ...real,
        update: (valores) => {
          updates++;
          if (updates === 1) {
            // Otro request actualizó la fila entre el SELECT y el UPDATE: cambia la revisión
            // y añade su ruta. El CAS debe fallar y reintentar sobre lo nuevo, sin perderla.
            filas[0].actualizada_en = 't1';
            filas[0].rutas = [...filas[0].rutas, 'u/ajena.pdf'];
            const builder = {
              eq: () => builder,
              in: () => builder,
              select: () => builder,
              then: (resolve) => resolve({ data: [], error: null }),
            };
            return builder;
          }
          return real.update(valores);
        },
      };
    },
  };
  const reconciliarPendientes = await cargarHelper(
    'reconciliarPendientes',
    'async function registrarPendiente',
    {
      TABLA_PENDIENTES: 'app_eliminacion_pendientes',
      BUCKET_PDFS: 'plan_pdfs',
      ESTADOS_ABIERTOS: ['pendiente', 'en_curso', 'auth_pendiente'],
      admin,
    },
  );
  const trabajo = await reconciliarPendientes(admin, 'u');
  assert.deepEqual(
    [...trabajo.rutas].sort(),
    ['u/1.pdf', 'u/ajena.pdf'],
    'el reintento por CAS conserva la ruta que sumó el request concurrente',
  );
  assert.equal(filas[0].actualizada_en !== 't0', true);
  assert.equal(filas[0].intentos, 1);
});

test('edge eliminar-cuenta: deleteUser se reintenta y 404 cuenta como éxito', async () => {
  const esUsuarioNoEncontrado = (err) => err?.status === 404;
  const cargarBorrarUsuario = (resultados) => {
    const llamadas = [];
    const admin = {
      auth: {
        admin: {
          deleteUser: async (id) => {
            llamadas.push(id);
            return resultados[Math.min(llamadas.length - 1, resultados.length - 1)];
          },
        },
      },
    };
    return { admin, llamadas, cargar: cargarHelper('borrarUsuario', 'async function limpiarTrasBorrado', {
      INTENTOS_AUTH: 2,
      esUsuarioNoEncontrado,
      admin,
    }) };
  };

  // Fallo transitorio y luego éxito: dos intentos, resultado limpio.
  {
    const { admin, llamadas, cargar } = cargarBorrarUsuario([
      { error: { message: 'red' } },
      { error: null },
    ]);
    const borrarUsuario = await cargar;
    assert.equal(await borrarUsuario(admin, 'uid-1'), null);
    assert.deepEqual(llamadas, ['uid-1', 'uid-1']);
  }

  // 404 en el reintento = la cuenta ya no existe: éxito idempotente.
  {
    const { admin, cargar } = cargarBorrarUsuario([
      { error: { message: 'red' } },
      { error: { status: 404, message: 'User not found' } },
    ]);
    assert.equal(await (await cargar)(admin, 'uid-1'), null);
  }

  // Fallo persistente: agota los intentos y devuelve el último mensaje (la fila
  // durable queda con «auth pendiente» y el siguiente intento la retoma).
  {
    const { admin, llamadas, cargar } = cargarBorrarUsuario([
      { error: { message: 'boom 1' } },
      { error: { message: 'boom 2' } },
    ]);
    assert.equal(await (await cargar)(admin, 'uid-1'), 'boom 2');
    assert.equal(llamadas.length, 2);
  }
});

// ── Simulación end-to-end de fallos (H-8): fakes de Storage/Auth/DB ──────────
// Se extraen los helpers reales del edge y se ejecutan la secuencia completa
// (listar → reconciliar → registrar → retirar → marcar auth → borrar → limpiar)
// tras CADA punto de fallo, verificando el estado final tras el fallo y tras el
// reintento. Sin Supabase ni red.

const ESTADOS_ABIERTOS = ['pendiente', 'en_curso', 'auth_pendiente'];
const TABLA_PENDIENTES = 'app_eliminacion_pendientes';
const esUsuarioNoEncontradoFake = (err) =>
  err?.status === 404 || /user not found|not found/i.test(err?.message ?? '');

/** Storage falso: conjunto de rutas; `list` deriva carpetas (id null) y archivos. */
function storageFalso(rutasIniciales) {
  const rutas = new Set(rutasIniciales);
  const fallos = { listEnLlamada: 0, removeEnLlamada: 0 };
  let llamadasList = 0;
  let llamadasRemove = 0;
  return {
    rutas,
    fallos,
    storage: {
      from: () => ({
        list: async (prefijo, { limit, offset }) => {
          llamadasList += 1;
          if (llamadasList === fallos.listEnLlamada) return { data: null, error: { message: 'list boom' } };
          const hijas = new Map();
          for (const ruta of rutas) {
            if (!ruta.startsWith(`${prefijo}/`)) continue;
            const resto = ruta.slice(prefijo.length + 1);
            const sep = resto.indexOf('/');
            const nombre = sep === -1 ? resto : resto.slice(0, sep);
            hijas.set(nombre, sep === -1 ? { name: nombre, id: 'f' } : { name: nombre, id: null });
          }
          const todas = [...hijas.values()].sort((a, b) => a.name.localeCompare(b.name));
          return { data: todas.slice(offset, offset + limit), error: null };
        },
        remove: async (lote) => {
          llamadasRemove += 1;
          if (llamadasRemove === fallos.removeEnLlamada) return { error: { message: `remove boom ${llamadasRemove}` } };
          lote.forEach((ruta) => rutas.delete(ruta));
          return { error: null };
        },
      }),
    },
  };
}

/** Contexto de simulación: filas + storage + auth con `deleteUser` configurable. */
async function contextoE2E(rutasIniciales, { deleteUserImpl = async () => ({ error: null }) } = {}) {
  const filas = [];
  const store = storageFalso(rutasIniciales);
  const llamadasAuth = [];
  const admin = {
    ...adminPendientes(filas),
    storage: store.storage,
    auth: {
      admin: {
        deleteUser: async (id) => {
          llamadasAuth.push(id);
          return deleteUserImpl(id, llamadasAuth.length);
        },
      },
    },
  };
  const recoger = await cargarHelper('recogerRutasArchivos', 'async function reconciliarPendientes', {});
  const reconciliar = await cargarHelper('reconciliarPendientes', 'async function registrarPendiente', {
    TABLA_PENDIENTES,
    BUCKET_PDFS: 'plan_pdfs',
    ESTADOS_ABIERTOS,
  });
  const registrar = await cargarHelper('registrarPendiente', 'async function leerFilaPendiente', {
    TABLA_PENDIENTES,
    BUCKET_PDFS: 'plan_pdfs',
  });
  const leerFila = await cargarHelper('leerFilaPendiente', 'async function anotarPendiente', {
    TABLA_PENDIENTES,
  });
  const anotar = await cargarHelper('anotarPendiente', 'async function cerrarPendiente', {
    TABLA_PENDIENTES,
    ESTADOS_ABIERTOS,
    leerFilaPendiente: leerFila,
  });
  const cerrar = await cargarHelper('cerrarPendiente', 'async function marcarAuthPendiente', {
    TABLA_PENDIENTES,
    ESTADOS_ABIERTOS,
    leerFilaPendiente: leerFila,
  });
  const marcar = await cargarHelper('marcarAuthPendiente', 'async function borrarUsuario', {
    TABLA_PENDIENTES,
    ESTADOS_ABIERTOS,
  });
  const borrar = await cargarHelper('borrarUsuario', 'async function limpiarTrasBorrado', {
    INTENTOS_AUTH: 3,
    esUsuarioNoEncontrado: esUsuarioNoEncontradoFake,
  });
  const retirar = await cargarHelper('retirarPdfs', 'Deno.serve(', {
    BUCKET_PDFS: 'plan_pdfs',
    LOTE_RETIRO: 2,
    anotarPendiente: anotar,
  });
  const limpiar = await cargarHelper('limpiarTrasBorrado', 'async function retirarPdfs', {
    BUCKET_PDFS: 'plan_pdfs',
    reconciliarPendientes: reconciliar,
    registrarPendiente: registrar,
    anotarPendiente: anotar,
    cerrarPendiente: cerrar,
    retirarPdfs: retirar,
    recogerRutasArchivos: recoger,
  });
  return { filas, admin, store, llamadasAuth, recoger, reconciliar, registrar, anotar, cerrar, marcar, borrar, retirar, limpiar };
}

/** Réplica de la secuencia del handler (pasos 4–7): devuelve { ok } o { ok:false, ... }. */
async function intentoE2E(ctx) {
  const { admin } = ctx;
  const rutasPrevias = await ctx.recoger(admin, 'plan_pdfs', 'u');
  const previo = await ctx.reconciliar(admin, 'u');
  const aRetirar = [...new Set([...(previo?.rutas ?? []), ...rutasPrevias])];
  let pendienteId = previo?.id ?? null;
  if (pendienteId === null) {
    pendienteId = await ctx.registrar(admin, 'u', aRetirar, 'eliminación iniciada');
    if (pendienteId === null) return { ok: false, etapa: 'registro' };
  } else if (aRetirar.length > 0) {
    await ctx.anotar(admin, pendienteId, aRetirar, 'retiro previo al borrado de auth');
  }
  if (aRetirar.length > 0) {
    const falloRetiro = await ctx.retirar(admin, aRetirar, pendienteId);
    if (falloRetiro) return { ok: false, etapa: 'retiro', falloRetiro };
    const frescas = await ctx.recoger(admin, 'plan_pdfs', 'u');
    if (frescas.length > 0) {
      const falloFrescas = await ctx.retirar(admin, frescas, pendienteId);
      if (falloFrescas) return { ok: false, etapa: 'sobrantes', falloFrescas };
    }
  }
  await ctx.marcar(admin, pendienteId, 'retiro completado; borrado de auth en curso');
  const falloAuth = await ctx.borrar(admin, 'u');
  if (falloAuth) {
    await ctx.marcar(admin, pendienteId, `storage retirado; auth pendiente: ${falloAuth}`);
    return { ok: false, etapa: 'auth', falloAuth };
  }
  await ctx.limpiar(admin, 'u');
  return { ok: true };
}

test('edge eliminar-cuenta (H-8): fallo del listado deja la cuenta intacta y sin fila', async () => {
  const ctx = await contextoE2E(['u/proy/1.pdf', 'u/proy/2.pdf']);
  ctx.store.fallos.listEnLlamada = 1;
  await assert.rejects(ctx.recoger(ctx.admin, 'plan_pdfs', 'u'), /list boom/);
  assert.equal(ctx.filas.length, 0, 'sin fila durable: nada se mutó');
  assert.equal(ctx.store.rutas.size, 2, 'Storage intacto');
  assert.equal(ctx.llamadasAuth.length, 0, 'Auth ni se intentó');
});

test('edge eliminar-cuenta (H-8): fallo a mitad del retiro deja solo lo pendiente; el reintento cierra', async () => {
  const rutas = ['u/proy/1.pdf', 'u/proy/2.pdf', 'u/proy/3.pdf', 'u/proy/4.pdf', 'u/proy/5.pdf'];
  const ctx = await contextoE2E(rutas);
  ctx.store.fallos.removeEnLlamada = 2;

  const intento1 = await intentoE2E(ctx);
  assert.equal(intento1.ok, false);
  assert.equal(intento1.etapa, 'retiro');
  assert.equal(ctx.filas.length, 1);
  assert.equal(ctx.filas[0].estado, 'en_curso', 'la fila marca eliminación en curso');
  assert.deepEqual(ctx.filas[0].rutas, rutas.slice(2), 'quedan solo lo no retirado');
  assert.equal(ctx.store.rutas.size, 3, 'dos objetos ya salieron de Storage');
  assert.equal(ctx.llamadasAuth.length, 0, 'deleteUser ni se intentó');

  const intento2 = await intentoE2E(ctx);
  assert.equal(intento2.ok, true);
  assert.equal(ctx.store.rutas.size, 0, 'Storage vacío tras el reintento');
  assert.equal(ctx.filas[0].estado, 'completada', 'la fila cerró');
  assert.ok(ctx.llamadasAuth.length > 0, 'Auth se borró en el reintento');
});

test('edge eliminar-cuenta (H-8/H-1): Auth falla tras retirar → auth_pendiente trazable; reintento cierra', async () => {
  const ctx = await contextoE2E(['u/proy/1.pdf'], {
    deleteUserImpl: async (_id, n) => (n <= 3 ? { error: { message: 'boom auth' } } : { error: null }),
  });

  const intento1 = await intentoE2E(ctx);
  assert.equal(intento1.etapa, 'auth');
  assert.equal(ctx.store.rutas.size, 0, 'Storage ya retirado antes del fallo de Auth');
  assert.equal(ctx.filas.length, 1);
  assert.equal(ctx.filas[0].estado, 'auth_pendiente', 'estado trazable de reanudación');
  assert.deepEqual(ctx.filas[0].rutas, [], 'sin rutas pendientes');

  const intento2 = await intentoE2E(ctx);
  assert.equal(intento2.ok, true, 'el reintento retoma desde auth_pendiente y cierra');
  assert.equal(ctx.filas.length, 1, 'sin filas huérfanas nuevas');
  assert.equal(ctx.filas[0].estado, 'completada');
});

test('edge eliminar-cuenta (H-8): 404 de deleteUser en el reintento = éxito y fila completada', async () => {
  const ctx = await contextoE2E(['u/proy/1.pdf'], {
    deleteUserImpl: async (_id, n) =>
      n <= 3 ? { error: { message: 'tran' } } : { error: { status: 404, message: 'User not found' } },
  });
  assert.equal((await intentoE2E(ctx)).ok, false);
  const reintento = await intentoE2E(ctx);
  assert.equal(reintento.ok, true);
  assert.equal(ctx.filas[0].estado, 'completada');
});

test('edge eliminar-cuenta (H-8/H-1): cuenta sin PDFs igual deja fila si Auth falla', async () => {
  const ctx = await contextoE2E([], {
    deleteUserImpl: async () => ({ error: { message: 'boom auth' } }),
  });
  const intento1 = await intentoE2E(ctx);
  assert.equal(intento1.etapa, 'auth');
  assert.equal(ctx.filas.length, 1, 'siempre hay registro trazable, no silencio');
  assert.equal(ctx.filas[0].estado, 'auth_pendiente');

  const ctx2 = await contextoE2E([], {
    deleteUserImpl: async () => ({ error: { message: 'boom auth' } }),
  });
  // Reanuda sobre la fila existente (nunca crea otra).
  ctx2.filas.push({ ...ctx.filas[0] });
  const reintento = await intentoE2E(ctx2);
  assert.equal(reintento.ok, false);
  assert.equal(ctx2.filas.length, 1, 'la fila se reutiliza, no se abandona');
});

test('edge eliminar-cuenta (H-12): concurrentes fusionan (no pisan) y cerrar exige rutas vacías', async () => {
  const ctx = await contextoE2E([]);
  const { admin, filas } = ctx;
  filas.push({
    id: 1, usuario_id: 'u', bucket: 'plan_pdfs', estado: 'en_curso',
    rutas: ['u/1.pdf'], intentos: 0, actualizada_en: '2026-01-01T00:00:00.000Z',
  });

  // Dos requests concurrentes anotan rutas distintas: se fusionan.
  await ctx.anotar(admin, 1, ['u/2.pdf'], 'request A');
  await ctx.anotar(admin, 1, ['u/3.pdf'], 'request B');
  assert.deepEqual(
    [...filas[0].rutas].sort(),
    ['u/1.pdf', 'u/2.pdf', 'u/3.pdf'],
    'ningún request pierde las rutas del otro',
  );

  // Cerrar con rutas pendientes: no cierra.
  await ctx.cerrar(admin, 1);
  assert.equal(filas[0].estado, 'en_curso', 'no se cierra con rutas pendientes');

  // Al vaciarlas (retiro terminado), el cierre sí entra.
  await ctx.anotar(admin, 1, [], 'retiro terminado', ['u/1.pdf', 'u/2.pdf', 'u/3.pdf']);
  assert.deepEqual(filas[0].rutas, []);
  await ctx.cerrar(admin, 1);
  assert.equal(filas[0].estado, 'completada');
  assert.deepEqual(filas[0].rutas, []);

  // Tras cerrar, anotar no resucita la fila (concurrencia tardía).
  await ctx.anotar(admin, 1, ['u/tardia.pdf'], 'concurrente tardío');
  assert.equal(filas[0].estado, 'completada', 'la fila cerrada no se resucita');
  assert.deepEqual(filas[0].rutas, [], 'sin rutas resucitadas');
});
