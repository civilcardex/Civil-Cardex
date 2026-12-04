// Registro de eventos de webhook en app_webhook_eventos (ronda pagos 2026-12-03).
//
// ANTES: las ramas del webhook que respondían 200/503 sin persistir (custom_data
// inválido, usuario de sandbox no permitido, cobro inválido, evento no gestionado)
// no dejaban NINGÚN rastro — un cobro inválido quedaba 'pendiente' sin marca y nadie
// podía auditar qué llegó de Paddle. AHORA: TODO evento entrante (paid/completed/
// payment_failed/customer/subscription/otros) queda registrado con el resultado de su
// procesamiento antes de responder.
//
// Idempotencia: registrar_evento_webhook (RPC SECURITY DEFINER) marca `duplicado: true`
// en detalle cuando el event_id ya estaba — el reenvío de Paddle procesa igual (la
// activación ya es idempotente) pero el registro lo distingue.

import type { clienteAdmin } from '../_shared/payment_utils.ts';

/** Lo que el webhook necesita de un evento ya verificado: shape mínimo compatible con
 *  EventEntity de @paddle/paddle-node-sdk (los datos varían por tipo de evento). */
export interface EventoVerificado {
  eventId: string;
  eventType: string;
  occurredAt?: string;
  data?: { id?: unknown; customData?: unknown } | null;
}

/** Extrae la referencia del intento que la transacción lleva en custom_data.
 *  Ej: { customData: { referencia: 'uuid-...' } } → 'uuid-...'; ausente/garbage → null. */
export function referenciaDeEvento(event: EventoVerificado): string | null {
  const custom = event.data?.customData;
  if (!custom || typeof custom !== 'object') return null;
  const referencia = (custom as Record<string, unknown>).referencia;
  return typeof referencia === 'string' && referencia ? referencia : null;
}

/** Registra el evento con su resultado. Lanza si la BD no pudo registrar → el webhook
 *  responde 503 y Paddle reintenta la entrega (nada de eventos desaparecidos).
 *  @param resultado etiqueta del procesamiento: 'activado' | 'revision' | 'duplicado' |
 *  'unbound' | 'entorno_distinto' | 'invalid:<motivo>' | 'ignorado:<motivo>' |
 *  'aviso_pago_fallido' | 'sincronizado'. */
export async function registrarEvento(
  admin: ReturnType<typeof clienteAdmin>,
  event: EventoVerificado,
  entorno: string,
  resultado: string,
): Promise<boolean> {
  const { data, error } = await admin.rpc('registrar_evento_webhook', {
    p_event_id: event.eventId,
    p_tipo_evento: event.eventType,
    p_resultado: resultado,
    p_referencia: referenciaDeEvento(event),
    p_txn_id: typeof event.data?.id === 'string' ? event.data.id : null,
    p_occurred_at: event.occurredAt ?? null,
    p_entorno: entorno,
  });
  if (error) throw new Error('registro_evento');
  return data === true;
}

/** Traduce el resultado de processPaymentEvent a la etiqueta del registro.
 *  Ej: 'activated' → 'activado'; 'invalid:balance' queda tal cual. */
export function etiquetaResultado(result: string): string {
  if (result === 'activated') return 'activado';
  if (result === 'review') return 'revision';
  return result;
}
