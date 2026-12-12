// paddle-webhook — edge function Paddle Billing (Supabase Edge).
//
// Webhook server-to-server de Paddle. POSTea SIN Authorization header ⇒ desplegar con
// verify_jwt = false (supabase/config.toml: [functions.paddle-webhook]).
//
// Contrato con Paddle: POST JSON con header
//   Paddle-Signature: ts=1671552777;h1=<hex HMAC-SHA256("{ts}:{rawBody}")>
// (clave PADDLE_WEBHOOK_SECRET, el "webhook secret" del endpoint — NO la API key; HMAC (Hash-based Message Authentication Code) firma el cuerpo con esa clave).
// El kit de desarrollo de Paddle verifica firma y antigüedad de ts al desempacar el evento (anti-replay: una firma vieja no pasa); si la verificación falla → 401 evento_no_verificado.
// Eventos manejados (ambos pasan por confirmar_pago_paddle, que vincula el cliente y el
// titular, exige el entorno de la orden y usa activar_suscripciones una sola vez por
// transacción):
//   · transaction.paid      → valida firma + monto contra app_pagos y activa.
//   · transaction.completed → idem (backup: si paid se pierde, completed activa).
//   · transaction.payment_failed → programa un aviso si la orden sigue pendiente.
//   · adjustment.created / adjustment.updated → reembolsos y contracargos: revoca los
//     tramos de la orden reembolsada (o pasa la orden a revisión) vía RPC (función en la Base de Datos invocada a distancia)
//     registrar_ajuste_pago (idempotente por adjustment_id).
// Los eventos de cliente y suscripción actualizan el espejo de facturación.
// REGISTRO (ronda pagos 2026-12-03): TODO evento entrante queda en app_webhook_eventos
// con el resultado de su procesamiento ('activado'/'revision'/'duplicado'/'unbound'/
// 'entorno_distinto'/'invalid:<motivo>'/'ignorado:<motivo>'/'aviso_pago_fallido'/
// 'sincronizado'/'tramos_revocados'/'revertido'/'sin_efecto') — ya no hay 200/503 sin
// rastro. Los reintentos de Paddle se marcan como duplicados (misma activación idempotente).
// Un fallo al registrar responde 503 para que Paddle reintente (nada de eventos
// desaparecidos). Confirma la entrega después de procesarla; 401 con firma inválida.

import {
  clienteAdmin,
  json,
  PADDLE_WEBHOOK_SECRET,
  usuarioPaddlePermitido,
} from '../_shared/payment_utils.ts';
import { entornoPaddle, EventName, paddle, type EventEntity } from '../_shared/paddleSdk.ts';
import { processPaymentEvent } from './paymentEvent.ts';
import { processAdjustmentEvent } from './adjustmentEvent.ts';
import { registrarEvento, etiquetaResultado } from './registrarEvento.ts';
import { sincronizarEvento, sincroniza } from './syncEvent.ts';

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'metodo_no_permitido' }, 405, req);

  if (!paddle || !PADDLE_WEBHOOK_SECRET) {
    console.error('paddle-webhook: configuración de Paddle incompleta');
    return json({ error: 'webhook_no_configurado' }, 500, req);
  }

  let event: EventEntity;
  try {
    event = await paddle.webhooks.unmarshal(
      await req.text(),
      PADDLE_WEBHOOK_SECRET,
      req.headers.get('Paddle-Signature') ?? '',
    );
  } catch {
    return json({ error: 'evento_no_verificado' }, 401, req);
  }

  const admin = clienteAdmin();
  try {
    if (event.eventType === EventName.TransactionPaymentFailed) {
      const { referencia, user_id } = event.data.customData ?? {};
      let resultado = 'ignorado:custom_data_invalido';
      let encolado: string | null = null;
      if (
        !event.data.subscriptionId &&
        typeof referencia === 'string' &&
        referencia &&
        typeof user_id === 'string'
      ) {
        if (!usuarioPaddlePermitido(user_id)) {
          resultado = 'ignorado:sandbox_usuario_no_permitido';
        } else {
          const { data, error } = await admin.rpc('encolar_correo_pago_fallido', {
            p_referencia: referencia,
            p_user_id: user_id,
            p_txn_id: event.data.id,
            p_entorno: entornoPaddle,
          });
          if (error) throw new Error('encolar_pago_fallido');
          encolado = data;
          resultado = data === 'aceptado' ? 'aviso_pago_fallido' : `ignorado:${data}`;
        }
      }
      await registrarEvento(admin, event, entornoPaddle, resultado);
      if (encolado === 'sin_vincular') return json({ error: 'pago_no_vinculado' }, 503, req);
      return json({ ok: true }, undefined, req);
    }
    if (
      event.eventType === EventName.AdjustmentCreated ||
      event.eventType === EventName.AdjustmentUpdated
    ) {
      // Reembolso/contracargo (o su reversión): la RPC (función en la Base de Datos invocada a distancia) aplica la política de
      // 20261203000005 y es idempotente por adjustment_id (reenvío → mismo resultado).
      const resultadoAjuste = await processAdjustmentEvent(event, {
        registrar: async (ajuste) => {
          const { data, error } = await admin.rpc('registrar_ajuste_pago', {
            p_adjustment_id: ajuste.adjustmentId,
            p_txn_id: ajuste.txnId,
            p_accion: ajuste.accion,
            p_monto_centavos: ajuste.montoCentavos,
            p_motivo: ajuste.motivo,
            p_entorno: entornoPaddle,
            p_occurred_at: ajuste.occurredAt,
          });
          if (error) throw new Error('registro_ajuste');
          return data as { resultado: string; duplicado: boolean };
        },
      });
      await registrarEvento(admin, event, entornoPaddle, resultadoAjuste);
      // Orden aún no vinculada: 503 para que Paddle reintente. La tarea de conciliación
      // (reprocesar_ajustes_pendientes) también lo recupera al vincular la transacción.
      if (resultadoAjuste === 'pendiente') return json({ error: 'ajuste_pendiente' }, 503, req);
      return json({ ok: true }, undefined, req);
    }
    if (
      event.eventType !== EventName.TransactionPaid &&
      event.eventType !== EventName.TransactionCompleted
    ) {
      await sincronizarEvento(event, admin);
      await registrarEvento(
        admin,
        event,
        entornoPaddle,
        sincroniza(event.eventType) ? 'sincronizado' : 'ignorado:tipo_no_gestionado',
      );
      return json({ ok: true }, undefined, req);
    }
    let resultado = 'ignorado:sandbox_usuario_no_permitido';
    if (usuarioPaddlePermitido(event.data.customData?.user_id)) {
      resultado = etiquetaResultado(
        await processPaymentEvent(event, {
          load: async (reference) => {
            const { data, error } = await admin
              .from('app_pagos')
              .select('id, estado, monto_centavos, moneda, user_id, txn_id, paddle_customer_id')
              .eq('referencia', reference)
              .maybeSingle();
            if (error) throw new Error('lectura_pago');
            return data;
          },
          review: async (id, motivo) => {
            const { error } = await admin
              .from('app_pagos')
              .update({ estado: 'revision', motivo_revision: motivo })
              .eq('id', id)
              .eq('estado', 'pendiente');
            if (error) throw new Error('actualizacion_pago');
          },
          activate: async (reference, transactionId, customerId) => {
            const { data, error } = await admin.rpc('confirmar_pago_paddle', {
              p_referencia: reference,
              p_txn_id: transactionId,
              p_customer_id: customerId,
              p_entorno: entornoPaddle,
            });
            if (error) throw new Error('activacion_pago');
            return data as string;
          },
        }),
      );
    }
    await registrarEvento(admin, event, entornoPaddle, resultado);
    // Un ajuste pudo llegar ANTES que este pago: con la txn ya vinculada se aplica ahora.
    const { error: reprocesoError } = await admin.rpc('reprocesar_ajustes_pendientes', {
      p_txn_id: event.data.id,
    });
    if (reprocesoError) {
      // PostgREST (puerta HTTP de la Base de Datos) devuelve el error en la respuesta (no lanza): sin esto se perdía en silencio.
      console.error('paddle-webhook: reproceso de ajustes pendientes:', reprocesoError.message);
      return json({ error: 'ajuste_pendiente' }, 503, req);
    }
    if (resultado === 'unbound') {
      console.error('paddle-webhook: orden de Paddle pendiente de vincular');
      return json({ error: 'pago_no_vinculado' }, 503, req);
    }
    if (resultado.startsWith('invalid:')) {
      // El mismo cuerpo firmado no cambia al reintentarlo. La orden pasó a 'revision'
      // con motivo_revision (rastro en app_webhook_eventos); otro evento válido aún
      // puede activarla desde la revisión.
      console.error('paddle-webhook: campos de cobro inválidos; no se activó la orden');
    }
    return json({ ok: true }, undefined, req);
  } catch {
    console.error('paddle-webhook: persistencia fallida; entrega reintentable');
    return json({ error: 'error_interno' }, 503, req);
  }
});
