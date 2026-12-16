// Contratos SQL de la ORDEN DE CHECKOUT ÚNICA (remediación H-03, migración
// 20261216000000) sobre PGlite desechable:
//   · La búsqueda de orden equivalente vive DENTRO de obtener_o_crear_orden_checkout
//     bajo el advisory lock por usuario: dos checkouts del mismo intento → 1 fila,
//     la segunda reutiliza la referencia (sin TOCTOU entre comprobar e insertar).
//   · paddle_entorno estricto: otra entorno abre orden nueva.
//   · Alcance ECONÓMICO estricto (tipo/cupo/fin/importe/moneda/entorno): distinta →
//     orden nueva; solo fechaEfecto (instante de cotización) → reutiliza.
//   · Orden con txn_id u > 2 h NO se reutiliza; el cap de 5/h sigue mandando
//     (NULL) pero reutilizar una existente no consume cap.
//   · reserva_creacion_transaccion (20261204000001) sigue sana sobre la orden
//     reutilizada; la función no es ejecutable por roles de cliente.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
const uid = '10000000-0000-4000-8000-000000000001';

const migrar = async (db, ruta) =>
  db.exec(await readFile(new URL(ruta, import.meta.url), 'utf8'));

const alcance = (sobre = {}) => ({
  version: 1,
  modulos: {
    flow: {
      tipo: 'compra',
      cupoBase: 0,
      incremento: 0,
      cupoObjetivo: 1,
      fechaEfecto: '2026-12-16T10:00:00Z',
      finCotizado: null,
      importeCentavos: 2500,
      moneda: 'USD',
      entorno: 'sandbox',
      ...sobre,
    },
  },
});

test('orden_checkout_unica: misma intento reutiliza; entorno/alcance distintos abren nueva; cap intacto', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create table public.app_pagos (
        id bigint generated always as identity primary key,
        referencia text unique not null,
        user_id uuid,
        modulos text[],
        periodo text,
        monto_centavos bigint,
        moneda text default 'USD',
        estado text not null default 'pendiente',
        txn_id text unique,
        puestos_por_modulo jsonb,
        paddle_entorno text,
        modo text,
        tipo_compra text,
        alcance jsonb,
        created_at timestamptz not null default now()
      );
    `);
    // Orden histórico: reserva de transacción única (20261204000001) y luego única.
    await migrar(db, '../migrations/20261204000001_reserva_creacion.sql');
    await migrar(db, '../migrations/20261216000000_orden_checkout_unica.sql');
    const filas = async (q, p = []) => (await db.query(q, p)).rows;
    const obtener = async (ref, { monto = 2500, entorno = 'sandbox', alc = alcance() } = {}) =>
      (
        await filas(
          `select public.obtener_o_crear_orden_checkout(
             $1::uuid, $2, array['flow']::text[], 'mensual', $3::bigint,
             '{"flow":1}'::jsonb, $4, 'individual', 'compra', $5::jsonb) as r`,
          [uid, ref, monto, entorno, JSON.stringify(alc)],
        )
      )[0].r;
    const n = async () =>
      (await filas('select count(*)::int as n from public.app_pagos'))[0].n;

    // Mismo intento x2: la segunda lleva su propia referencia pero devuelve la de la
    // primera con reutilizada=true → una sola fila (anti-duplicado, sin TOCTOU).
    assert.deepEqual(await obtener('ref-1'), { referencia: 'ref-1', reutilizada: false });
    assert.deepEqual(await obtener('ref-2'), { referencia: 'ref-1', reutilizada: true });
    assert.equal(await n(), 1);

    // Otro entorno de pasarela: orden NUEVA aunque todo lo demás coincida.
    assert.deepEqual(
      await obtener('ref-3', {
        entorno: 'production',
        alc: alcance({ entorno: 'production' }),
      }),
      { referencia: 'ref-3', reutilizada: false },
    );
    assert.equal(await n(), 2);

    // Alcance económico distinto (importe por módulo) → orden nueva.
    assert.deepEqual(await obtener('ref-4', { alc: alcance({ importeCentavos: 2600 }) }), {
      referencia: 'ref-4',
      reutilizada: false,
    });
    assert.equal(await n(), 3);

    // Solo difiere fechaEfecto (instante de cotizar, segundos entre reintentos):
    // reutiliza la orden de arriba.
    assert.deepEqual(
      await obtener('ref-5', { alc: alcance({ fechaEfecto: '2026-12-16T10:00:07Z' }) }),
      { referencia: 'ref-1', reutilizada: true },
    );

    // Orden con txn_id atada ya no es reutilizable: abre nueva.
    await db.exec("update public.app_pagos set txn_id = 'txn_aaaaaaaaaaaaaaaaaaaaaaaaaa' where referencia = 'ref-1'");
    assert.deepEqual(await obtener('ref-6'), { referencia: 'ref-6', reutilizada: false });

    // Orden > 2 h: tampoco reutilizable (ventana cerrada). Insert directo (ya vieja).
    await db.exec(`
      insert into public.app_pagos
        (referencia, user_id, modulos, periodo, monto_centavos, puestos_por_modulo,
         paddle_entorno, modo, tipo_compra, alcance, created_at)
      values ('ref-vieja', '${uid}', array['flow'], 'mensual', 8800, '{"flow":1}'::jsonb,
              'sandbox', 'individual', 'compra', '${JSON.stringify(alcance())}'::jsonb,
              now() - interval '3 hours');
    `);
    assert.deepEqual(await obtener('ref-7', { monto: 8800 }), {
      referencia: 'ref-7',
      reutilizada: false,
    });

    // Cap de 5 intenciones/h sigue vivo: pendientes < 1 h: ref-1 (txn, pendiente),
    // ref-3, ref-4, ref-6, ref-7 = 5 → la 6ª distinta devuelve NULL.
    assert.equal(await obtener('ref-8', { monto: 8811 }), null);
    // …pero reutilizar una existente NO consume cap: ref-3 (production) sigue viva.
    assert.deepEqual(
      await obtener('ref-9', { entorno: 'production', alc: alcance({ entorno: 'production' }) }),
      { referencia: 'ref-3', reutilizada: true },
    );

    // La reserva de transacción única por referencia sigue intacta sobre la
    // orden reutilizada: reservada → preparando (una sola creación).
    const reservarRef3 = async () =>
      (await filas('select public.reservar_creacion_transaccion($1) as r', ['ref-3']))[0].r;
    assert.equal((await reservarRef3()).estado, 'reservada');
    assert.equal((await reservarRef3()).estado, 'preparando');

    // Permiso: roles de cliente no ejecutan la función.
    await db.exec('set role authenticated;');
    await assert.rejects(
      filas(
        `select public.obtener_o_crear_orden_checkout(
           '${uid}'::uuid, 'x', array['flow']::text[], 'mensual', 1::bigint, '{}'::jsonb, 'sandbox')`,
      ),
      /permission denied/,
    );
    await db.exec('reset role;');

    assert.equal(
      String((await filas('select public.deployment_schema_version() as v'))[0].v),
      '20261216000000',
    );
  } finally {
    await db.close();
  }
});
