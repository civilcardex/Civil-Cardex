// Contratos de la RESERVA DE CREACIÓN de la transacción (H-02, ronda 2026-12-04):
//   · PGlite: los RPC de 20261204000001 serializan la fila de app_pagos — una reserva
//     fresca bloquea a la paralela, la vinculada devuelve su txn, la vencida/incierta
//     manda a conciliar y el rechazo definitivo anula la orden.
//   · Lógica pura (creacionTransaccion.ts) con store simulado: 10 requests concurrentes
//     producen UNA sola creación; una respuesta perdida se recupera por conciliación; un
//     rechazo definitivo libera la orden como anulada.
// PGlite es de UNA conexión: la contención real (dos requests esperando el FOR UPDATE) se
// valida en el piloto contra pruebas; aquí se comprueba la semántica secuencial.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  conciliarPorPaginas,
  crearTransaccionDeOrden,
  txnDeConciliacion,
  TOPE_CONCILIACION_MS,
  VENTANA_CONCILIACION_MS,
} from '../functions/crear-checkout/creacionTransaccion.ts';
import { elegirOrdenAbierta } from '../functions/crear-checkout/ordenAbierta.ts';

const TXN = `txn_${'a'.repeat(26)}`;

test('RPC de reserva: reservada → preparando → vinculada, vencida/incierta concilia y rechazo anula', async () => {
  const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
  const migrationsDir = fileURLToPath(new URL('../migrations/', import.meta.url));
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table public.app_pagos (
        id bigint generated always as identity primary key,
        referencia text unique not null,
        estado text not null default 'pendiente',
        txn_id text,
        creacion_estado text,
        creacion_en timestamptz,
        creacion_detalle jsonb
      );
    `);
    const sql = await readFile(
      `${migrationsDir}20261204000001_reserva_creacion.sql`,
      'utf8',
    );
    await db.exec(sql);
    const filas = async (consulta, params = []) => (await db.query(consulta, params)).rows;
    const reservar = async (ref) =>
      (await filas('select public.reservar_creacion_transaccion($1) as r', [ref]))[0].r;
    const rechaza = async (promesa, patron) =>
      await assert.rejects(promesa, (error) => {
        assert.match(String(error.message ?? error), patron);
        return true;
      });

    await db.exec(`insert into public.app_pagos (referencia) values ('ref-1')`);
    assert.deepEqual(await reservar('ref-1'), { estado: 'reservada' });
    // Otra request inmediata: la reserva está fresca (< 60 s) → no crea.
    assert.deepEqual(await reservar('ref-1'), { estado: 'preparando' });
    // La ganadora vincula: los reintentos recuperan el txn.
    await db.query("select public.vincular_creacion_orden('ref-1', $1, '{\"url\":\"x\"}')", [
      TXN,
    ]);
    assert.deepEqual(await reservar('ref-1'), { estado: 'vinculada', txn_id: TXN });
    // Jamás se pisa el txn de otra request.
    await rechaza(
      db.query("select public.vincular_creacion_orden('ref-1', 'txn_otro')"),
      /txn_distinto/,
    );

    // Reserva vencida (reloj de la BD) → se retoma y manda a conciliar.
    await db.exec(`
      update public.app_pagos
         set creacion_estado = 'preparando', creacion_en = now() - interval '2 minutes'
       where referencia = 'ref-1';
    `);
    assert.deepEqual(await reservar('ref-1'), {
      estado: 'conciliar',
      txn_id: TXN,
      previo: 'preparando',
    });

    // Intento incierto sin txn → también concilia (puede haber una txn huérfana).
    await db.exec(`
      insert into public.app_pagos (referencia) values ('ref-2');
      update public.app_pagos set creacion_estado = 'incierto' where referencia = 'ref-2';
    `);
    assert.equal((await reservar('ref-2')).estado, 'conciliar');
    // Rechazo definitivo de una orden pendiente sin txn → anulada (no consume el cap).
    const liberada = (
      await filas("select public.liberar_creacion_orden('ref-2', 'rechazada') as r")
    )[0].r;
    assert.deepEqual(liberada, { creacion_estado: 'rechazada', estado: 'anulada' });
    await rechaza(
      db.query("select public.reservar_creacion_transaccion('ref-2')"),
      /orden_no_reservable/,
    );
    assert.equal(
      String((await filas('select public.deployment_schema_version() as v'))[0].v),
      '20261204000001',
    );
  } finally {
    await db.close();
  }
});

/** Store simulado con la MISMA semántica de la reserva (fresca/vinculada/conciliar). */
function storeSimulado({ perdida = false, rechazo = false } = {}) {
  const orden = {
    txn: null,
    creacionEn: new Date().toISOString(),
    fresca: false,
    previo: null,
    huerfano: null,
    estado: 'pendiente',
  };
  let creaciones = 0;
  let resolverCreacion = null;
  const liberaciones = [];
  return {
    orden,
    liberaciones,
    get creaciones() {
      return creaciones;
    },
    resolverCreacion: () => resolverCreacion?.(),
    store: {
      reservar: async () => {
        if (orden.txn) return { estado: 'vinculada', txn_id: orden.txn };
        if (orden.fresca) return { estado: 'preparando' };
        orden.fresca = true;
        if (orden.previo) return { estado: 'conciliar', previo: orden.previo };
        return { estado: 'reservada' };
      },
      buscarPorReferencia: async () => ({ creacion_en: orden.creacionEn, txn_id: orden.txn }),
      conciliar: async (_ref, desde, hasta) => {
        orden.conciliacion = { desde, hasta };
        return orden.huerfano
          ? { estado: 'encontrada', txnId: orden.huerfano }
          : { estado: 'sin_coincidencia' };
      },
      vincular: async (_ref, txn) => {
        orden.txn = txn;
        orden.fresca = false;
      },
      liberar: async (_ref, estado) => {
        liberaciones.push(estado);
        orden.previo = estado;
        orden.fresca = false;
        if (estado === 'rechazada' && !orden.txn) orden.estado = 'anulada';
      },
      crearTransaccion: async () => {
        creaciones += 1;
        if (perdida) return { ok: false, definitivo: false };
        if (rechazo) return { ok: false, definitivo: true };
        await new Promise((resolve) => {
          resolverCreacion = resolve;
        });
        return { ok: true, transactionId: TXN, checkoutUrl: 'https://checkout.test' };
      },
    },
  };
}

test('concurrencia: 10 requests del mismo intento producen UNA sola creación', async () => {
  const f = storeSimulado();
  const promesas = Array.from({ length: 10 }, () => crearTransaccionDeOrden('ref', f.store));
  await new Promise((resolve) => setTimeout(resolve, 0));
  f.resolverCreacion();
  const resultados = await Promise.all(promesas);
  assert.equal(f.creaciones, 1, 'solo la dueña de la reserva llamó a Paddle');
  assert.equal(resultados.filter((r) => r.ok).length, 1);
  assert.equal(resultados.filter((r) => !r.ok && r.senal === 'EN_CURSO').length, 9);
});

test('respuesta perdida: queda incierta y el siguiente intento recupera la txn huérfana', async () => {
  const f = storeSimulado({ perdida: true });
  assert.deepEqual(await crearTransaccionDeOrden('ref', f.store), {
    ok: false,
    senal: 'INCIERTO',
  });
  assert.deepEqual(f.liberaciones, ['incierto']);
  f.orden.huerfano = TXN; // Paddle SÍ creó la transacción; la respuesta se perdió.
  const recuperada = await crearTransaccionDeOrden('ref', f.store);
  assert.deepEqual(recuperada, {
    ok: true,
    transactionId: TXN,
    checkoutUrl: '',
    recuperada: true,
  });
  assert.equal(f.creaciones, 1, 'no se creó una segunda transacción');
  // La ventana tiene tope superior: no se barren todas las transacciones desde la creación.
  const span =
    Date.parse(f.orden.conciliacion.hasta) - Date.parse(f.orden.conciliacion.desde);
  assert.equal(span, VENTANA_CONCILIACION_MS + TOPE_CONCILIACION_MS);
});

test('rechazo definitivo: libera como rechazada y la orden queda anulada', async () => {
  const f = storeSimulado({ rechazo: true });
  assert.deepEqual(await crearTransaccionDeOrden('ref', f.store), {
    ok: false,
    senal: 'RECHAZADA',
  });
  assert.deepEqual(f.liberaciones, ['rechazada']);
  assert.equal(f.orden.estado, 'anulada');
});

test('reserva en conciliar con txn ya atada: la devuelve sin llamar a Paddle', async () => {
  const llamadas = [];
  const store = {
    reservar: async () => ({ estado: 'conciliar', txn_id: TXN, previo: 'preparando' }),
    buscarPorReferencia: async () => {
      llamadas.push('buscar');
      return null;
    },
    conciliar: async () => {
      llamadas.push('conciliar');
      return { estado: 'sin_coincidencia' };
    },
    vincular: async () => {
      llamadas.push('vincular');
    },
    liberar: async () => {
      llamadas.push('liberar');
    },
    crearTransaccion: async () => {
      llamadas.push('crear');
      return { ok: false, definitivo: true };
    },
  };
  assert.deepEqual(await crearTransaccionDeOrden('ref', store), {
    ok: true,
    transactionId: TXN,
    checkoutUrl: '',
    recuperada: true,
  });
  assert.deepEqual(llamadas, []);
});

test('conciliación: solo la txn de la MISMA referencia y con formato válido', () => {
  const respuesta = {
    data: [
      { id: TXN, custom_data: { referencia: 'otra' } },
      { id: 'txn_invalido', custom_data: { referencia: 'ref' } },
      { id: TXN, custom_data: { referencia: 'ref' } },
    ],
  };
  assert.equal(txnDeConciliacion(respuesta, 'ref'), TXN);
  assert.equal(txnDeConciliacion(respuesta, 'sin-coincidencia'), null);
  assert.equal(txnDeConciliacion(null, 'ref'), null);
});

test('conciliación inconclusa: NO crea otra transacción y conserva la reserva', async () => {
  const f = storeSimulado({ perdida: true });
  await crearTransaccionDeOrden('ref', f.store); // deja la orden en 'incierto'
  f.store.conciliar = async () => ({ estado: 'inconclusa' });
  assert.deepEqual(await crearTransaccionDeOrden('ref', f.store), {
    ok: false,
    senal: 'INCIERTO',
  });
  assert.equal(f.creaciones, 1, 'una búsqueda incompleta nunca autoriza crear otra');
});

test('segunda página: la txn se encuentra y no se crea otra', async () => {
  const primera = new URL('https://sandbox-api.paddle.com/transactions');
  const segunda = 'https://sandbox-api.paddle.com/transactions?after=abc';
  const pagina = (items, hasMore, next) => ({
    data: items,
    meta: { pagination: { has_more: hasMore, next } },
  });
  const pedidas = [];
  const res = await conciliarPorPaginas(
    'ref',
    primera,
    primera.origin,
    async (url) => {
      pedidas.push(url.toString());
      if (pedidas.length === 1) {
        const items = Array.from({ length: 200 }, (_, i) => ({
          id: `txn_${String(i).padStart(26, '0')}`,
          custom_data: {},
        }));
        return pagina(items, true, segunda);
      }
      return pagina([{ id: TXN, custom_data: { referencia: 'ref' } }], false, null);
    },
  );
  assert.deepEqual(res, { estado: 'encontrada', txnId: TXN });
  assert.equal(pedidas.length, 2);
});

test('cursor de otro origen: inconclusa (nunca se sigue un next ajeno)', async () => {
  const url = new URL('https://sandbox-api.paddle.com/transactions');
  const res = await conciliarPorPaginas('ref', url, url.origin, async () => ({
    data: [],
    meta: {
      pagination: { has_more: true, next: 'https://evil.example.com/transactions?after=x' },
    },
  }));
  assert.deepEqual(res, { estado: 'inconclusa' });
});

test('página ilegible o presupuesto agotado: inconclusa', async () => {
  const url = new URL('https://sandbox-api.paddle.com/transactions');
  assert.deepEqual(await conciliarPorPaginas('ref', url, url.origin, async () => null), {
    estado: 'inconclusa',
  });
  let reloj = 0;
  assert.deepEqual(
    await conciliarPorPaginas('ref', url, url.origin, async () => ({ data: [] }), {
      presupuestoMs: 10,
      ahora: () => (reloj += 100),
    }),
    { estado: 'inconclusa' },
  );
});

test('última página llena sin coincidencia: sin_coincidencia', async () => {
  const url = new URL('https://sandbox-api.paddle.com/transactions');
  assert.deepEqual(
    await conciliarPorPaginas('ref', url, url.origin, async () => ({
      data: Array.from({ length: 30 }, () => ({ id: TXN })),
      meta: { pagination: { has_more: false } },
    })),
    { estado: 'sin_coincidencia' },
  );
});

// H-03 (2026-12-16): la equivalencia de orden abierta exige además entorno de
// pasarela y alcance ECONÓMICO. Misma forma pura que el RPC nuevo (mismo criterio,
// espejo en ordenAbierta.ts): entorno/alcance distinto → abrir orden nueva.
test('orden abierta: entorno o alcance distintos no reutilizan (H-03)', () => {
  const alcanceDe = (sobre = {}) => ({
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
  const base = {
    referencia: 'ref',
    modulos: ['flow'],
    periodo: 'mensual',
    puestos_por_modulo: { flow: 1 },
    monto_centavos: 2500,
    modo: 'individual',
    tipo_compra: 'compra',
    paddle_entorno: 'sandbox',
    alcance: alcanceDe(),
  };
  const intento = {
    modulos: ['flow'],
    periodo: 'mensual',
    puestosPorModulo: { flow: 1 },
    montoCentavos: 2500,
    modo: 'individual',
    tipoCompra: 'compra',
    paddleEntorno: 'sandbox',
    alcance: alcanceDe(),
  };
  assert.equal(elegirOrdenAbierta([base], intento), 'ref');
  // Otro entorno de pasarela → no reutiliza.
  assert.equal(elegirOrdenAbierta([base], { ...intento, paddleEntorno: 'production' }), null);
  // Mismo alcance económico, distinto instante de cotización → reutiliza.
  assert.equal(
    elegirOrdenAbierta([base], {
      ...intento,
      alcance: alcanceDe({ fechaEfecto: '2026-12-16T10:00:07Z' }),
    }),
    'ref',
  );
  // Importe/alcance distinto (fin cotizado) → no reutiliza.
  assert.equal(
    elegirOrdenAbierta([base], {
      ...intento,
      alcance: alcanceDe({ tipo: 'ampliacion', finCotizado: '2027-01-01T00:00:00Z' }),
    }),
    null,
  );
});

test('página sin confirmación de fin: inconclusa aunque esté vacía', async () => {
  const url = new URL('https://sandbox-api.paddle.com/transactions');
  assert.deepEqual(await conciliarPorPaginas('ref', url, url.origin, async () => ({ data: [] })), {
    estado: 'inconclusa',
  });
});
