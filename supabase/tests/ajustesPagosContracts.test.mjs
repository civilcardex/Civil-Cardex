// Unitarios PUROS de AJUSTES DE PAGO (ronda 3 de suscripciones, 2026-12-03), con store
// mockeado (patrón paymentContracts): la clasificación del edge — (action, type, status)
// de Paddle → acción de la política; acciones fuera de política y estados sin efecto no
// llaman a la RPC; el monto se normaliza. Sin base de datos ni SQL.
// La política SQL de registrar_ajuste_pago vive en ajustesPagosSqlContracts.test.mjs
// — registrar ese hermano en el paso CI de contratos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clasificarAjuste,
  montoAjusteCentavos,
  processAdjustmentEvent,
} from '../functions/paddle-webhook/adjustmentEvent.ts';

// ═══ Capa unitaria: clasificación del edge antes de tocar la BD ════════════════════════
// (action, type) del evento real del SDK 3.12 → acción de la política aprobada.
test('clasificarAjuste: refund full/partial y chargeback/reverse según el SDK de Paddle', () => {
  assert.equal(clasificarAjuste('refund', 'full'), 'reembolso_total');
  assert.equal(clasificarAjuste('refund', 'partial'), 'reembolso_parcial');
  assert.equal(clasificarAjuste('refund', null), 'reembolso_parcial'); // sin type → conservador
  assert.equal(clasificarAjuste('chargeback', 'full'), 'contracargo');
  assert.equal(clasificarAjuste('chargeback', 'partial'), 'contracargo'); // la disputa impugna la orden
  assert.equal(clasificarAjuste('chargeback_reverse', 'full'), 'reversion');
  // Fuera de política: el crédito acredita saldo (no devuelve dinero) y el warning es un
  // aviso previo — ni revocan ni marcan revisión.
  assert.equal(clasificarAjuste('credit', 'full'), null);
  assert.equal(clasificarAjuste('credit_reverse', 'full'), null);
  assert.equal(clasificarAjuste('chargeback_warning', 'full'), null);
  assert.equal(clasificarAjuste('chargeback_warning_reverse', 'full'), null);
});

test('montoAjusteCentavos: total firmado de Paddle a centavos absolutos; basura → null', () => {
  assert.equal(montoAjusteCentavos('2500'), 2500);
  assert.equal(montoAjusteCentavos('-2500'), 2500); // el ajuste llega negativo; el monto es lo devuelto
  assert.equal(montoAjusteCentavos('0'), 0);
  assert.equal(montoAjusteCentavos('12x00'), null);
  assert.equal(montoAjusteCentavos(undefined), null);
  assert.equal(montoAjusteCentavos(2500), null); // siempre string en el SDK
});

// Fixture del ajuste: forma real de adjustment.created (paddle-node-sdk 3.12.0,
// IAdjustmentNotificationResponse — camelCase tras el unmarshal del SDK). No son datos reales.
const refundFull = {
  eventType: 'adjustment.created',
  occurredAt: '2026-12-03T10:00:00Z',
  data: {
    id: 'adj_01m87kb8may8jn1z4yvbh4gpps',
    action: 'refund',
    type: 'full',
    status: 'approved',
    transactionId: 'txn_01m87kb8may8jn1z4yvbh4gpps',
    reason: 'Customer request',
    totals: { total: '-2500', currencyCode: 'USD' },
  },
};

function storeQueResponde(resultado) {
  const llamadas = [];
  return {
    llamadas,
    store: {
      registrar: async (ajuste) => {
        llamadas.push(ajuste);
        return { resultado, duplicado: false };
      },
    },
  };
}

test('reembolso total aprobado llega a la RPC con la acción y el monto normalizados', async () => {
  const f = storeQueResponde('tramos_revocados');
  assert.equal(await processAdjustmentEvent(refundFull, f.store), 'tramos_revocados');
  assert.deepEqual(f.llamadas, [
    {
      adjustmentId: 'adj_01m87kb8may8jn1z4yvbh4gpps',
      txnId: 'txn_01m87kb8may8jn1z4yvbh4gpps',
      accion: 'reembolso_total',
      montoCentavos: 2500,
      motivo: 'Customer request',
      occurredAt: '2026-12-03T10:00:00Z',
    },
  ]);
});

test('el resultado de la política pasa tal cual (duplicado lo marca el registro del webhook)', async () => {
  const f = storeQueResponde('sin_efecto');
  const evento = structuredClone(refundFull);
  evento.data.transactionId = 'txn_otra_desconocida';
  assert.equal(await processAdjustmentEvent(evento, f.store), 'sin_efecto');
  const r = storeQueResponde('revertido');
  r.store.registrar = async () => ({ resultado: 'revertido', duplicado: true });
  assert.equal(await processAdjustmentEvent(refundFull, r.store), 'revertido');
});

test('parcial → reembolso_parcial; contracargo → contracargo; reverse → reversion', async () => {
  const parcial = structuredClone(refundFull);
  parcial.data.type = 'partial';
  parcial.data.totals.total = '500';
  const f1 = storeQueResponde('revision');
  assert.equal(await processAdjustmentEvent(parcial, f1.store), 'revision');
  assert.equal(f1.llamadas[0].accion, 'reembolso_parcial');

  const chargeback = structuredClone(refundFull);
  chargeback.data.action = 'chargeback';
  chargeback.data.type = 'full';
  const f2 = storeQueResponde('tramos_revocados');
  assert.equal(await processAdjustmentEvent(chargeback, f2.store), 'tramos_revocados');
  assert.equal(f2.llamadas[0].accion, 'contracargo');

  const reversal = structuredClone(refundFull);
  reversal.eventType = 'adjustment.updated'; // la reversión puede llegar como updated
  reversal.data.action = 'chargeback_reverse';
  const f3 = storeQueResponde('revertido');
  assert.equal(await processAdjustmentEvent(reversal, f3.store), 'revertido');
  assert.equal(f3.llamadas[0].accion, 'reversion');
});

test('fuera de política o sin efecto monetario NO llama a la RPC', async () => {
  const f = storeQueResponde('tramos_revocados');
  const credit = structuredClone(refundFull);
  credit.data.action = 'credit';
  assert.equal(await processAdjustmentEvent(credit, f.store), 'ignorado:accion_no_gestionada');
  const warning = structuredClone(refundFull);
  warning.data.action = 'chargeback_warning';
  assert.equal(await processAdjustmentEvent(warning, f.store), 'ignorado:accion_no_gestionada');
  for (const status of ['pending_approval', 'rejected', 'reversed']) {
    const e = structuredClone(refundFull);
    e.data.status = status;
    assert.equal(await processAdjustmentEvent(e, f.store), `ignorado:ajuste_${status}`);
  }
  assert.deepEqual(f.llamadas, [], 'ningún caso filtrado tocó la RPC');
});

test('evento ajeno o sin id → ignored; un fallo de la RPC se propaga (Paddle reintenta)', async () => {
  const f = storeQueResponde('tramos_revocados');
  assert.equal(
    await processAdjustmentEvent({ eventType: 'transaction.refunded' }, f.store),
    'ignored:tipo_no_ajuste',
  );
  const sinId = structuredClone(refundFull);
  sinId.data.id = undefined;
  assert.equal(await processAdjustmentEvent(sinId, f.store), 'ignored:tipo_no_ajuste');
  const roto = {
    ...storeQueResponde('tramos_revocados'),
    store: { registrar: async () => { throw new Error('temporal'); } },
  };
  await assert.rejects(processAdjustmentEvent(refundFull, roto.store), /temporal/);
  assert.deepEqual(f.llamadas, []);
});
