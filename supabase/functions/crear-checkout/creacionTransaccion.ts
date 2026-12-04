// Reserva y creación de la transacción de Paddle — LÓGICA PURA (ronda H-02, 2026-12-04).
//
// Problema (H-02): dos requests paralelas de crear-checkout podían pasar juntas el paso de
// orden reutilizable con la MISMA orden 'pendiente' sin txn, llamar AMBAS a Paddle y dejar
// DOS transacciones cobrables para una orden. Solución: la creación se RESERVA en la fila
// (RPC reservar_creacion_transaccion, migración 20261204000001) y solo la request que
// obtiene la reserva llama a Paddle; las demás reciben señal de "en curso" y el cliente
// reintenta solo (cuando la ganadora vinculó, la reserva responde 'vinculada' con el txn).
//
// Este módulo no toca NI la BD NI la red: todo efecto entra por `StoreCreacion` inyectado
// (las RPCs de reserva y los fetch a Paddle viven en index.ts) — así los contratos se
// testean con un store simulado sin Deno (paymentContracts.test.mjs).

/** Respuesta de reservar_creacion_transaccion (migración 20261204000001). */
export interface ReservaRemota {
  estado: 'vinculada' | 'preparando' | 'conciliar' | 'reservada';
  /** Presente en 'vinculada' y en 'conciliar' cuando la orden ya lleva txn atado. */
  txn_id?: string | null;
  /** creacion_estado previo cuando la reserva se retomó ('incierto', 'preparando'…). */
  previo?: string | null;
}

/** Resultado del POST a Paddle que hace el store. `definitivo`: Paddle CONTESTÓ un error
 *  (4xx/5xx o id inválido) → la orden se anula; false = red murió sin respuesta → queda
 *  'incierto' y la conciliación del siguiente intento la recupera. */
export interface CreacionRemota {
  ok: boolean;
  transactionId?: string;
  checkoutUrl?: string;
  definitivo?: boolean;
}

/** Efectos que la lógica necesita del edge: RPCs de reserva (BD) + llamadas a Paddle. */
export interface StoreCreacion {
  reservar: (referencia: string) => Promise<ReservaRemota>;
  /** Lee creacion_en/txn_id de la orden: define la VENTANA de búsqueda de la conciliación. */
  buscarPorReferencia: (
    referencia: string,
  ) => Promise<{ creacion_en: string | null; txn_id: string | null } | null>;
  /** GET /transactions de Paddle filtrado por custom_data.referencia (la API NO filtra por
   *  custom_data: el filtro va en el edge). Devuelve el txn id o null. Falla → throw. */
  conciliar: (referencia: string, desdeISO: string) => Promise<string | null>;
  vincular: (referencia: string, txnId: string, detalle?: Record<string, unknown>) => Promise<void>;
  liberar: (
    referencia: string,
    estado: 'rechazada' | 'incierto',
    detalle?: Record<string, unknown>,
  ) => Promise<void>;
  crearTransaccion: (referencia: string) => Promise<CreacionRemota>;
}

/** Resultado para el edge: ok con el txn (nuevo o RECUPERADO por conciliación) o una señal. */
export type ResultadoCreacion =
  | { ok: true; transactionId: string; checkoutUrl: string; recuperada: boolean }
  | { ok: false; senal: 'EN_CURSO' | 'RECHAZADA' | 'INCIERTO' };

/** Margen de la ventana de conciliación sobre creacion_en (ms): cubre el timeout del fetch
 *  (20 s) y reintentos internos. Ej: creacion_en = T → se busca txn creadas desde T−60 s. */
export const VENTANA_CONCILIACION_MS = 60_000;

/** Filtro puro de la lista de transacciones de Paddle por custom_data.referencia:
 *  Ej: {data:[{id:'txn_01…',custom_data:{referencia:'ref'}}]}, 'ref' → 'txn_01…'. */
export function txnDeConciliacion(respuesta: unknown, referencia: string): string | null {
  const items = (respuesta as { data?: unknown } | null)?.data;
  if (!Array.isArray(items)) return null;
  for (const item of items) {
    const t = item as { id?: unknown; custom_data?: unknown };
    const custom = t.custom_data as { referencia?: unknown } | null | undefined;
    if (
      typeof t.id === 'string' &&
      /^txn_[a-z0-9]{26}$/.test(t.id) &&
      custom &&
      typeof custom.referencia === 'string' &&
      custom.referencia === referencia
    ) {
      return t.id;
    }
  }
  return null;
}

/**
 * Reserva la orden y crea (o RECUPERA) su transacción de Paddle: una sola request crea;
 * las paralelas reciben 'EN_CURSO'; un rechazo definitivo libera con 'rechazada' (la orden
 * queda anulada y el siguiente intento abre orden nueva); una respuesta perdida libera con
 * 'incierto' y el siguiente intento la recupera por conciliación.
 * Ej: crearTransaccionDeOrden('ref', store) → { ok: true, transactionId: 'txn_01…', recuperada: false }.
 */
export async function crearTransaccionDeOrden(
  referencia: string,
  store: StoreCreacion,
): Promise<ResultadoCreacion> {
  const reserva = await store.reservar(referencia);

  // Otro request ya vinculó el txn (paralela ganadora, o reintento posterior): devuélvelo.
  if (reserva.estado === 'vinculada') {
    return {
      ok: true,
      transactionId: reserva.txn_id ?? '',
      checkoutUrl: '',
      recuperada: true,
    };
  }
  // Otra request está creando AHORA (reserva fresca < 60 s): el cliente reintenta solo.
  if (reserva.estado === 'preparando') return { ok: false, senal: 'EN_CURSO' };

  if (reserva.estado === 'conciliar' && reserva.txn_id) {
    // La orden YA lleva txn atada (p. ej. la vinculó el webhook): no hace falta Paddle.
    return { ok: true, transactionId: reserva.txn_id, checkoutUrl: '', recuperada: true };
  }

  if (reserva.estado === 'conciliar') {
    // Ventana desde creacion_en (la marca de la reserva/intento que pudo crear la txn).
    const orden = await store.buscarPorReferencia(referencia);
    const baseMs = orden?.creacion_en ? Date.parse(orden.creacion_en) : NaN;
    const desdeISO = new Date(
      (Number.isFinite(baseMs) ? baseMs : Date.now()) - VENTANA_CONCILIACION_MS,
    ).toISOString();
    const txn = await store.conciliar(referencia, desdeISO);
    if (txn) {
      await store.vincular(referencia, txn);
      return { ok: true, transactionId: txn, checkoutUrl: '', recuperada: true };
    }
    // Sin huérfana: la reserva ya nos dejó 'preparando' → crea normal (cae abajo).
  }

  const creada = await store.crearTransaccion(referencia);
  if (creada.ok && creada.transactionId) {
    await store.vincular(referencia, creada.transactionId, {
      checkout_url: creada.checkoutUrl ?? '',
    });
    return {
      ok: true,
      transactionId: creada.transactionId,
      checkoutUrl: creada.checkoutUrl ?? '',
      recuperada: false,
    };
  }
  if (creada.definitivo) {
    // Paddle CONTESTÓ un rechazo: la orden se anula (sin txn) → no consume el cap de
    // intenciones y el siguiente intento crea orden nueva.
    await store.liberar(referencia, 'rechazada');
    return { ok: false, senal: 'RECHAZADA' };
  }
  // Sin respuesta (timeout/abort): puede existir una txn que NUNCA vimos → 'incierto';
  // el cliente vuelve a consultar y la conciliación del siguiente intento la recupera.
  await store.liberar(referencia, 'incierto');
  return { ok: false, senal: 'INCIERTO' };
}
