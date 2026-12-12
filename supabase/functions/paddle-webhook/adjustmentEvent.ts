// Procesamiento de ajustes de Paddle Billing — reembolsos y contracargos (ronda pagos
// 2026-12-03). El dinero volvió → el acceso que esa compra financió muere (revocación de
// tramos en la RPC registrar_ajuste_pago, migración 20261203000005).
//
// Forma del evento tomada del kit de desarrollo de Paddle (@paddle/paddle-node-sdk 3.12.0, dist/types, interfaces
// IAdjustmentNotificationResponse / AdjustmentCreatedEvent):
//   eventType: 'adjustment.created' | 'adjustment.updated'   (NO existe transaction.adjusted)
//   data: { id 'adj_…', action, type, status, transactionId, reason,
//           totals: { total, … }, … }
//   action: 'refund' | 'chargeback' | 'chargeback_reverse' | 'credit' | 'credit_reverse'
//           | 'chargeback_warning' | 'chargeback_warning_reverse'
//   type:   'full' | 'partial'   ·   status: 'pending_approval' | 'approved' | 'rejected'
//           | 'reversed'   ·   reason: texto libre del merchant.
// La reversión NO llega como action 'reversal': Paddle crea un ajuste NUEVO con
// action='chargeback_reverse' cuando se gana la disputa — por eso también se enruta
// adjustment.updated (trae el tránsito pending_approval → approved).

/** Ajuste ya verificado por firma: shape mínimo de AdjustmentNotification del SDK. */
export interface AjusteEvento {
  eventType: string;
  occurredAt?: string;
  data?: {
    id: string;
    action: string;
    type?: string | null;
    status: string;
    transactionId: string;
    reason?: string | null;
    totals?: { total?: string | null } | null;
  } | null;
}

/** Datos que recibe la RPC (función en la Base de Datos invocada a distancia) registrar_ajuste_pago (política en SQL (lenguaje de consultas de la Base de Datos) de 20261203000005). */
export interface AjusteEntrante {
  adjustmentId: string;
  txnId: string;
  /** 'reembolso_total' | 'reembolso_parcial' | 'contracargo' | 'reversion'. */
  accion: string;
  montoCentavos: number | null;
  motivo: string | null;
  occurredAt: string | null;
}

/** Persistencia simulable en pruebas: la RPC (función en la Base de Datos invocada a distancia) es idempotente por adjustment_id y devuelve el
 *  resultado de la política junto con la marca de reenvío. Un fallo de infraestructura se
 *  propaga (throw) para que Paddle reintente la entrega. */
export interface AjusteStore {
  registrar: (ajuste: AjusteEntrante) => Promise<{ resultado: string; duplicado: boolean }>;
}

/** Monto devuelto en centavos desde totals.total de Paddle. Ej: '-2500' → 2500; basura →
 *  null (el ajuste se registra sin monto: la política no depende del importe). */
export function montoAjusteCentavos(total: unknown): number | null {
  if (typeof total !== 'string' || !/^-?\d+$/.test(total)) return null;
  const monto = Math.abs(Number(total));
  return Number.isSafeInteger(monto) ? monto : null;
}

/**
 * Traduce (action, type) de Paddle a la acción de la política aprobada. Devuelve null
 * cuando la acción queda FUERA de la política ('credit' acredita saldo sin devolver
 * dinero; 'chargeback_warning' avisa de un contracargo que aún no existió): ni revocan ni
 * marcan revisión — el registro del webhook los deja como ignorados.
 * Ej: ('refund', 'full') → 'reembolso_total'; ('chargeback', 'partial') → 'contracargo'.
 */
export function clasificarAjuste(action: string, type: string | null | undefined): string | null {
  switch (action) {
    case 'refund':
      return type === 'full' ? 'reembolso_total' : 'reembolso_parcial';
    case 'chargeback':
      // La disputa impugna la orden entera aunque el monto sea parcial: revoca igual.
      return 'contracargo';
    case 'chargeback_reverse':
      return 'reversion';
    default:
      return null;
  }
}

/**
 * Procesa un evento de ajuste ya autenticado y devuelve la etiqueta para
 * app_webhook_eventos. Un fallo de persistencia debe rechazar la entrega.
 *
 * Resultados (los que la política SQL (lenguaje de consultas de la Base de Datos) puede devolver, más los filtros del edge):
 *   · 'tramos_revocados'        — reembolso total o contracargo: acceso de esa orden muerto.
 *   · 'revision'                — reembolso parcial: tramos intactos, revisión manual.
 *   · 'revertido'               — contracargo ganado: tramos restaurados.
 *   · 'sin_efecto'              — txn desconocida (o reversión sin revocación previa).
 *   · 'pendiente'              — la txn aún no está vinculada a una orden: el webhook responde
 *                                503 para reintentar y la conciliación la reprocesa al vincular.
 *   · 'ignorado:ajuste_<estado>' — aún sin efecto monetario (pending_approval/rejected/
 *                                  reversed; la reversión real llega por
 *                                  chargeback_reverse).
 *   · 'ignorado:accion_no_gestionada' — credit y chargeback_warning: fuera de política.
 *   · 'ignored:tipo_no_ajuste'  — evento ajeno (defensa: el índice solo enruta ajustes).
 */
export async function processAdjustmentEvent(
  { eventType, occurredAt, data }: AjusteEvento,
  store: AjusteStore,
): Promise<string> {
  if (eventType !== 'adjustment.created' && eventType !== 'adjustment.updated') {
    return 'ignored:tipo_no_ajuste';
  }
  if (!data || typeof data.id !== 'string' || !data.id) return 'ignored:tipo_no_ajuste';

  // Solo 'approved' tiene efecto monetario: un reembolso pendiente de aprobación (o
  // rechazado) no saca acceso; cuando se apruebe llega adjustment.updated y entra aquí.
  if (data.status !== 'approved') return `ignorado:ajuste_${data.status}`;

  const accion = clasificarAjuste(data.action, data.type);
  if (accion === null) return 'ignorado:accion_no_gestionada';

  const { resultado } = await store.registrar({
    adjustmentId: data.id,
    txnId: typeof data.transactionId === 'string' ? data.transactionId : '',
    accion,
    montoCentavos: montoAjusteCentavos(data.totals?.total),
    motivo: typeof data.reason === 'string' && data.reason ? data.reason : null,
    occurredAt: occurredAt ?? null,
  });
  return resultado;
}
