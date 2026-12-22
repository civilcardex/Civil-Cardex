// Contratos PUROS de pagos (sin BD): la matemática de precios del edge, el candado 409 de
// importe esperado y el procesador de eventos de Paddle con store simulado. Los montos van
// en centavos USD (dólares estadounidenses × 100): ej. flow mensual lista = 2500.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processPaymentEvent } from '../functions/paddle-webhook/paymentEvent.ts';
import { elegirOrdenAbierta } from '../functions/crear-checkout/ordenAbierta.ts';
import {
  CATALOGO_LISTA,
  DESCUENTO_BASE,
  DESCUENTO_POR_MODULO,
  DESCUENTO_POR_PUESTOS,
  PUESTOS_TOPE_AUTOMATICO,
  calcularTotalOrdenConVerificacion,
} from '../functions/_shared/pricing.ts';
import * as datosPrecios from '../functions/_shared/precios-data.ts';

// pricing.ts debe re-exportar la fuente única sin desviar valores: si alguien vuelve a
// duplicar un literal en el edge, este test lo atrapa antes de cobrar un precio distinto.
test('pricing.ts re-exporta la fuente única y conserva la matemática de totales', () => {
  assert.deepEqual(CATALOGO_LISTA, datosPrecios.CATALOGO_LISTA);
  assert.deepEqual(DESCUENTO_BASE, datosPrecios.DESCUENTO_BASE);
  assert.equal(DESCUENTO_POR_MODULO, datosPrecios.DESCUENTO_POR_MODULO);
  assert.deepEqual(DESCUENTO_POR_PUESTOS, datosPrecios.DESCUENTO_POR_PUESTOS);
  assert.equal(PUESTOS_TOPE_AUTOMATICO, datosPrecios.PUESTOS_TOPE_AUTOMATICO);
  assert.equal(
    calcularTotalOrdenConVerificacion(['flow'], 'mensual', undefined, {}, null).totalCentavos,
    2500,
  );
  assert.equal(
    calcularTotalOrdenConVerificacion(['flow', 'manage'], 'anual', undefined, {}, null)
      .totalCentavos,
    40500,
  );
});

// ── Contrato 409 precio_cambiado de crear-checkout: verificación del importe esperado ─────
// El edge llama calcularTotalOrdenConVerificacion(precios, …) ANTES de registrar la fila de pago:
// coincide → sigue; difiere → 409 SIN crear nada; sin importe/basura → null (compatibilidad).

test('calcularTotalOrdenConVerificacion: importe correcto confirma (true) con desglose completo', () => {
  const precios = { flow: { mensual: 2500, semestral: 15000, anual: 30000 } };
  const r = calcularTotalOrdenConVerificacion(['flow'], 'mensual', {}, precios, 2500);
  assert.equal(r.importeConfirmado, true);
  assert.equal(r.totalCentavos, 2500);
  assert.equal(r.desglose.moneda, 'USD');
  assert.deepEqual(r.desglose.modulos, [
    { modulo: 'flow', puestos: 1, precioUnitarioCentavos: 2500, subtotalCentavos: 2500 },
  ]);
  assert.equal(r.desglose.descuentoBasePct, 0);
  assert.equal(r.desglose.descuentoVolumenPct, 0);
});

test('calcularTotalOrdenConVerificacion: importe distinto del total server → false (edge responde 409)', () => {
  // 2 puestos: bruto 5000, volumen −10% → 4500; el cliente vio 2500 (precio viejo).
  const precios = { flow: { mensual: 2500, semestral: 15000, anual: 30000 } };
  const r = calcularTotalOrdenConVerificacion(['flow'], 'mensual', { flow: 2 }, precios, 2500);
  assert.equal(r.importeConfirmado, false);
  assert.equal(r.totalCentavos, 4500);
  assert.equal(r.desglose.descuentoVolumenPct, 10);
});

test('calcularTotalOrdenConVerificacion: ausente (undefined/null) → null (compatibilidad); basura → false (409)', () => {
  const precios = { flow: { mensual: 2500, semestral: 15000, anual: 30000 } };
  for (const ausente of [undefined, null]) {
    const r = calcularTotalOrdenConVerificacion(['flow'], 'mensual', {}, precios, ausente);
    assert.equal(r.importeConfirmado, null, `importeEsperado=${String(ausente)}`);
    assert.equal(r.totalCentavos, 2500);
  }
  for (const invalido of ['2500', NaN, -5, 0]) {
    const r = calcularTotalOrdenConVerificacion(['flow'], 'mensual', {}, precios, invalido);
    assert.equal(r.importeConfirmado, false, `importeEsperado=${String(invalido)}`);
    assert.equal(r.totalCentavos, 2500);
  }
});

// H-4 (ronda 4): catálogo BD vacío o parcial → false SIEMPRE, con o sin importe del cliente:
// el cobro usaría el literal embebido (solo display). Catálogo completo + sin importe → null.
test('calcularTotalOrdenConVerificacion: BD vacía o parcial nunca confirma (false), sin depender del importe', () => {
  for (const precios of [{}, { flow: { mensual: 2500, semestral: 15000, anual: 30000 } }]) {
    for (const importe of [undefined, null, 2500]) {
      const r = calcularTotalOrdenConVerificacion(['flow', 'manage'], 'mensual', {}, precios, importe);
      assert.equal(r.importeConfirmado, false, `precios=${JSON.stringify(precios)} importe=${String(importe)}`);
    }
  }
  const completo = {
    flow: { mensual: 2500, semestral: 15000, anual: 30000 },
    manage: { mensual: 2500, semestral: 15000, anual: 30000 },
  };
  assert.equal(
    calcularTotalOrdenConVerificacion(['flow', 'manage'], 'mensual', {}, completo, undefined)
      .importeConfirmado,
    null,
  );
});

test('calcularTotalOrdenConVerificacion: redondeo de decimales del cliente y precios de BD', () => {
  // BD con precio distinto al literal; cliente manda 2549.9 → se redondea a 2550 y coincide.
  const precios = { flow: { mensual: 2550, semestral: 15000, anual: 30000 } };
  const r = calcularTotalOrdenConVerificacion(['flow'], 'mensual', {}, precios, 2549.9);
  assert.equal(r.importeConfirmado, true);
  assert.equal(r.totalCentavos, 2550);
  assert.equal(r.desglose.modulos[0].precioUnitarioCentavos, 2550); // usa app_precios, no el literal
});

// ── Orden reutilizable de crear-checkout (ordenAbierta.ts): el MISMO intento de compra ───
// reutiliza la referencia de una orden 'pendiente' sin txn (≤2 h — ventana aplicada por el
// SELECT del edge) en vez de insertar otra fila que agote el cap de 5 intenciones/h.

test('orden reutilizable: el mismo intento reutiliza la referencia aunque cambie el orden de claves', () => {
  const candidatas = [
    {
      referencia: 'ref-nueva',
      modulos: ['manage', 'flow'],
      periodo: 'anual',
      puestos_por_modulo: { manage: 2, flow: 1 },
      monto_centavos: 31500,
    },
  ];
  const intento = {
    modulos: ['flow', 'manage'],
    periodo: 'anual',
    puestosPorModulo: { flow: 1, manage: 2 },
    montoCentavos: 31500,
  };
  assert.equal(elegirOrdenAbierta(candidatas, intento), 'ref-nueva');
});

test('orden reutilizable: un intento distinto (monto/periodo/puestos/módulos) crea orden nueva', () => {
  const candidatas = [
    {
      referencia: 'ref-vieja',
      modulos: ['flow'],
      periodo: 'mensual',
      puestos_por_modulo: { flow: 1 },
      monto_centavos: 2500,
    },
  ];
  const base = { modulos: ['flow'], periodo: 'mensual', puestosPorModulo: { flow: 1 } };
  assert.equal(elegirOrdenAbierta(candidatas, { ...base, montoCentavos: 2500 }), 'ref-vieja');
  // Cambió el precio en BD entre intentos → NO reutiliza (pagaría a ciegas otro monto).
  assert.equal(elegirOrdenAbierta(candidatas, { ...base, montoCentavos: 2550 }), null);
  assert.equal(
    elegirOrdenAbierta(candidatas, { ...base, periodo: 'anual', montoCentavos: 27000 }),
    null,
  );
  assert.equal(
    elegirOrdenAbierta(candidatas, { ...base, puestosPorModulo: { flow: 2 }, montoCentavos: 4500 }),
    null,
  );
  assert.equal(
    elegirOrdenAbierta(candidatas, {
      modulos: ['flow', 'manage'],
      periodo: 'mensual',
      puestosPorModulo: { flow: 1, manage: 1 },
      montoCentavos: 4500,
    }),
    null,
  );
  assert.equal(elegirOrdenAbierta([], { ...base, montoCentavos: 2500 }), null);
});

// Campos de transaction.paid y transaction.completed de los ejemplos oficiales de Paddle,
// con identificadores y valores de nuestra orden sintética. No son datos de un pago real.
const paid = {
  eventType: 'transaction.paid',
  data: {
    id: 'txn_01m87kb8may8jn1z4yvbh4gpps',
    customerId: 'ctm_01m87kb8may8jn1z4yvbh4gpps',
    customData: { referencia: 'order-1', user_id: 'u1' },
    details: { totals: { grandTotal: '2500', balance: '0', currencyCode: 'USD' } },
  },
};
const completed = { ...paid, eventType: 'transaction.completed' };

/** Orden sintética `order-1` (pendiente, 2500 centavos USD) con store en memoria:
 *  `failNext()` hace fallar la siguiente activación una sola vez, para probar el reintento. */
function fixture() {
  const row = {
    id: 1,
    estado: 'pendiente',
    motivo_revision: null,
    monto_centavos: 2500,
    moneda: 'USD',
    user_id: 'u1',
    txn_id: paid.data.id,
    paddle_customer_id: null,
  };
  let outage = false;
  let calls = 0;
  return {
    row,
    get calls() {
      return calls;
    },
    failNext() {
      outage = true;
    },
    store: {
      load: async (ref) => (ref === 'order-1' ? row : null),
      review: async (id, motivo) => {
        assert.equal(id, 1);
        assert.equal(typeof motivo === 'string' && motivo.length > 0, true, 'motivo requerido');
        row.estado = 'revision';
        row.motivo_revision = motivo;
      },
      activate: async (reference, transactionId, customerId) => {
        assert.equal(reference, 'order-1');
        assert.equal(transactionId, paid.data.id);
        assert.equal(customerId, paid.data.customerId);
        if (outage) {
          outage = false;
          throw new Error('temporal');
        }
        if (row.estado === 'pendiente') {
          row.estado = 'aprobado';
          calls += 1;
        }
        row.paddle_customer_id = customerId;
        return 'activado';
      },
    },
  };
}

test('un fallo transitorio se propaga; completed puede reintentar; duplicados no activan dos veces', async () => {
  const f = fixture();
  f.failNext();
  await assert.rejects(processPaymentEvent(paid, f.store), /temporal/);
  assert.equal(f.row.estado, 'pendiente');
  assert.equal(await processPaymentEvent(completed, f.store), 'activated');
  // Fuera de orden: paid llega OTRA vez después de aprobar → 'duplicado', sin cambios.
  assert.equal(await processPaymentEvent(paid, f.store), 'duplicado');
  assert.equal(f.calls, 1);
});

test('un cobro inválido pasa a revisión con el motivo persistido y nunca activa', async () => {
  const f = fixture();
  const event = structuredClone(completed);
  event.data.details.totals.grandTotal = '12x00';
  assert.equal(await processPaymentEvent(event, f.store), 'invalid:totales_formato');
  assert.equal(f.row.estado, 'revision');
  assert.equal(f.row.motivo_revision, 'cobro_invalido:totales_formato');
  assert.equal(f.calls, 0);
  // Ya está en revisión manual: un evento posterior se ignora (ronda pagos 2026-12-03).
  assert.equal(await processPaymentEvent(completed, f.store), 'ignored:estado_revision');
});

test('un pago menor al esperado pasa a revisión con motivo y no activa', async () => {
  const f = fixture();
  const event = structuredClone(completed);
  event.data.details.totals.grandTotal = '2400';
  assert.equal(await processPaymentEvent(event, f.store), 'review');
  assert.equal(f.row.estado, 'revision');
  assert.equal(f.row.motivo_revision, 'monto_menor');
  assert.equal(f.calls, 0);
});

test('un balance distinto de cero es un cobro inválido (nunca activa)', async () => {
  const f = fixture();
  const event = structuredClone(completed);
  event.data.details.totals.balance = '500';
  assert.equal(await processPaymentEvent(event, f.store), 'invalid:balance_pendiente');
  assert.equal(f.row.motivo_revision, 'cobro_invalido:balance_pendiente');
  assert.equal(f.calls, 0);
});

test('el entorno distinto del webhook no activa la orden (confirmar_pago_paddle lo reporta)', async () => {
  const f = fixture();
  const entornoAjeno = {
    ...f.store,
    activate: async () => 'entorno_distinto',
  };
  assert.equal(await processPaymentEvent(completed, entornoAjeno), 'entorno_distinto');
  assert.equal(f.calls, 0);
  assert.equal(f.row.estado, 'pendiente');
});

test('la referencia de una orden no permite activar otra transacción de Paddle', async () => {
  const f = fixture();
  const otra = structuredClone(completed);
  otra.data.id = 'txn_00000000000000000000000000';
  assert.equal(await processPaymentEvent(otra, f.store), 'ignored:txn_distinto');
  f.row.txn_id = null;
  assert.equal(await processPaymentEvent(completed, f.store), 'unbound');
  assert.equal(f.calls, 0);
});

test('una orden histórica aprobada puede vincular la facturación sin renovar el acceso', async () => {
  const f = fixture();
  f.row.estado = 'aprobado';
  assert.equal(await processPaymentEvent(completed, f.store), 'activated');
  assert.equal(f.row.paddle_customer_id, paid.data.customerId);
  assert.equal(f.calls, 0);
});

test('un evento firmado no relacionado con nuestra orden no activa', async () => {
  const f = fixture();
  const event = structuredClone(paid);
  event.data.customData.user_id = 'u2';
  assert.equal(await processPaymentEvent(event, f.store), 'ignored:titular_distinto');
  assert.equal(
    await processPaymentEvent({ eventType: 'transaction.created' }, f.store),
    'ignored:tipo_no_pago',
  );
  assert.equal(
    await processPaymentEvent({ eventType: 'transaction.paid' }, f.store),
    'ignored:tipo_no_pago',
  );
  assert.equal(f.calls, 0);
});
