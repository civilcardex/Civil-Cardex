interface PaymentOrder {
  id: number;
  estado: string;
  monto_centavos: number;
  moneda: string;
  user_id: string;
  txn_id: string | null;
  paddle_customer_id: string | null;
}

interface PaymentStore {
  load: (reference: string) => Promise<PaymentOrder | null>;
  /** Marca la orden 'revision' con el motivo (ronda pagos 2026-12-03: el motivo queda
   *  en motivo_revision para soporte — antes era una marca sin explicación). */
  review: (id: number, motivo: string) => Promise<void>;
  /** Confirma el cobro vía confirmar_pago_paddle. Devuelve el resultado de la RPC (función en la Base de Datos invocada a distancia):
   *  'activado' | 'ya_vinculado' | 'entorno_distinto' | 'revision' | 'ignorado'. Un fallo
   *  de infraestructura se propaga (throw) para que Paddle reintente la entrega. */
  activate: (reference: string, transactionId: string, customerId: string) => Promise<string>;
}

interface PaymentEvent {
  eventType: string;
  data?: {
    id: string;
    customerId: string | null;
    subscriptionId?: string | null;
    customData: Record<string, unknown> | null;
    details: {
      totals: { grandTotal: string; balance: string | null; currencyCode: string } | null;
    } | null;
  };
}

/** Monto de Paddle en texto a centavos USD (dólares estadounidenses) enteros y seguros.
 *  Ej: '2500' → 2500; '25.00' o '-1' → null (solo se aceptan dígitos).
 * @param value Texto recibido de Paddle.
 * @returns Centavos, o null si no es un entero no negativo representable sin perder precisión. */
function cents(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const amount = Number(value);
  return Number.isSafeInteger(amount) ? amount : null;
}

/**
 * Procesa un evento ya autenticado. Un fallo de persistencia debe rechazar la entrega.
 *
 * Resultados (el webhook los registra tal cual en app_webhook_eventos):
 *   · 'activated'            — cobro válido: activa (o vincula facturación de una aprobada).
 *   · 'duplicado'            — cobro válido pero la orden YA estaba aprobada y vinculada:
 *                              llegó fuera de orden (completed tras paid) → sin cambios.
 *   · 'review'               — cobro por MENOS de lo esperado (cupón/moneda) → revisión manual.
 *   · 'invalid:<motivo>'     — campos del cobro no confiables → revisión manual, nunca activa.
 *   · 'unbound'              — Paddle creó la transacción pero la orden aún no la vinculó.
 *   · 'entorno_distinto'     — el evento es de OTRO entorno que la orden (p. ej. un evento
 *                              de sandbox llegó sobre una orden de production) → sin activar.
 *   · 'ignored:<motivo>'     — no aplica procesar: sin orden, titular distinto, txn ajena…
 * Ej: orden 'pendiente' con la misma txn, moneda igual y monto cobrado no menor que el esperado → delega la activación y devuelve 'activated'.
 */
export async function processPaymentEvent({ eventType, data }: PaymentEvent, store: PaymentStore) {
  if (
    !data ||
    data.subscriptionId ||
    (eventType !== 'transaction.paid' && eventType !== 'transaction.completed')
  ) {
    return 'ignored:tipo_no_pago';
  }
  const custom = data.customData;
  const reference = custom?.referencia;
  if (typeof reference !== 'string' || !reference) return 'ignored:sin_referencia';

  const order = await store.load(reference);
  if (!order) return 'ignored:sin_orden';
  if (custom?.user_id !== order.user_id) return 'ignored:titular_distinto';
  // Fuera de orden: paid activó y completed llega después → sin cambios, pero el
  // registro lo distingue de un evento verdaderamente ajeno.
  if (order.estado === 'aprobado' && order.paddle_customer_id !== null) return 'duplicado';
  // Procesable: pendiente, o aprobada histórica SIN facturación vinculada (solo vincula).
  if (order.estado !== 'pendiente' && order.estado !== 'aprobado') {
    return `ignored:estado_${order.estado}`;
  }
  if (!order.txn_id) return 'unbound';
  if (data.id !== order.txn_id) return 'ignored:txn_distinto';

  const totals = data.details?.totals;
  const amount = cents(totals?.grandTotal);
  const balance = cents(totals?.balance);
  // Cobro inválido = dinero en juego con datos no confiables: revisión manual con el
  // motivo persistido; otro evento válido aún puede activar la orden desde 'revision'.
  if (!/^txn_[a-z0-9]{26}$/.test(order.txn_id)) {
    if (order.estado === 'pendiente') await store.review(order.id, 'cobro_invalido:txn_formato');
    return 'invalid:txn_formato';
  }
  if (typeof data.customerId !== 'string' || !/^ctm_[a-z0-9]{26}$/.test(data.customerId)) {
    if (order.estado === 'pendiente')
      await store.review(order.id, 'cobro_invalido:customer_formato');
    return 'invalid:customer_formato';
  }
  if (amount === null || balance === null || typeof totals?.currencyCode !== 'string') {
    if (order.estado === 'pendiente')
      await store.review(order.id, 'cobro_invalido:totales_formato');
    return 'invalid:totales_formato';
  }
  if (balance !== 0) {
    if (order.estado === 'pendiente')
      await store.review(order.id, 'cobro_invalido:balance_pendiente');
    return 'invalid:balance_pendiente';
  }
  if (totals.currencyCode !== order.moneda || amount < order.monto_centavos) {
    const motivo = totals.currencyCode !== order.moneda ? 'moneda_distinta' : 'monto_menor';
    if (order.estado === 'pendiente') await store.review(order.id, motivo);
    return 'review';
  }
  const confirmado = await store.activate(reference, order.txn_id, data.customerId as string);
  if (confirmado === 'entorno_distinto') return 'entorno_distinto';
  // H-01: el alcance aceptado ya no cuadra (cupo/fin cambiaron) → revisión manual, sin
  // tramos. El motivo queda en app_pagos.motivo_revision.
  if (confirmado === 'revision') return 'review';
  if (confirmado === 'ignorado') return 'ignored:carrera_estado';
  return 'activated';
}
