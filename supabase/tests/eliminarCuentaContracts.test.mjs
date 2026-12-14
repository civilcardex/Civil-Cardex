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
    'deleteUser',
  ]) {
    assert.ok(edge.includes(esperado), `edge sin: ${esperado}`);
  }
  // H-02: NINGUNA mutación de BD antes de deleteUser. La edge ya no llama al
  // RPC de preparación: las FK SET NULL/CASCADE lo resuelven en el borrado.
  assert.ok(
    !edge.includes("rpc('preparar_eliminacion_cuenta'"),
    'la edge no debe preparar (anonimizar/borrar) antes de deleteUser',
  );
  // Orden: re-autenticar → LISTAR (sin mutar) → deleteUser → retirar PDFs →
  // registrar pendiente si el retiro falló.
  const orden = [
    edge.indexOf('signInWithPassword'),
    edge.indexOf('await recogerRutasArchivos(admin'),
    edge.indexOf('admin.auth.admin.deleteUser'),
    edge.indexOf('.remove(rutasFinales)'),
    edge.indexOf('await registrarPendiente('),
  ];
  assert.ok(orden.every((i) => i >= 0), 'faltan piezas del flujo');
  assert.deepEqual(
    orden,
    [...orden].sort((a, b) => a - b),
    'orden reauth→list→deleteUser→remove→registrarPendiente',
  );
  // Aborto sin mutación si el listado falla: entre el primer listado y
  // deleteUser solo puede haber el 500 de aborto — ni retiro ni RPC.
  const hastaDeleteUser = edge.slice(
    edge.indexOf('await recogerRutasArchivos(admin'),
    edge.indexOf('admin.auth.admin.deleteUser'),
  );
  assert.ok(hastaDeleteUser.includes('error_interno'), 'el fallo de listado aborta con 500');
  assert.ok(!hastaDeleteUser.includes('.remove('), 'sin retiro de Storage antes de deleteUser');
  assert.ok(!hastaDeleteUser.includes('.rpc('), 'sin RPC de BD antes de deleteUser');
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
