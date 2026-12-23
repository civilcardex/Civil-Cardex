// subscription-emails — avisos por correo de suscripciones (Supabase Edge), pensados para dispararse en horario con una tarea externa.
//
// Solo entra quien presente el secreto compartido en el encabezado X-Subscription-Email-Secret (comparación en tiempo constante); sin él → 401 y no se reclama ningún correo.
// Con autorización: barre los avisos agotados, reclama un lote (RPC (función en la Base de Datos invocada a distancia) reclamar_correos_suscripcion) y envía cada aviso con clave de idempotencia por entorno y clave.
// El aviso de pago fallido solo sale si la orden sigue 'pendiente' y Paddle confirma el rechazo (failed/canceled/past_due); un estado sin cobro confirmado ni rechazo (billed, draft, ready) se reintenta, y si el cobro entró después el aviso se cierra con rastro sin enviarse.
// Ej: petición sin el secreto → { error: 'no_autorizado' } (401); con el secreto y el lote vacío → { enviados: 0, fallidos: 0 }.

import { timingSafeEqual } from 'node:crypto';
import { APP_URL, clienteAdmin, json, PADDLE_API_BASE } from '../_shared/payment_utils.ts';
import { paddle } from '../_shared/paddleSdk.ts';

/** Aviso ya reclamado de la cola: clave, tipo, intentos al reclamarlo, correo destino, módulos, referencia de la orden y fin de vigencia (fecha_fin) si aplica. */
interface Correo {
  clave: string;
  tipo: 'pago' | 'pago_fallido' | 'vencimiento';
  intentos: number;
  email: string;
  modulos: ('flow' | 'manage')[];
  referencia: string;
  fecha_fin: string | null;
}

const encoder = new TextEncoder();
const cronSecret = Deno.env.get('SUBSCRIPTION_EMAIL_CRON_SECRET');
const apiKey = Deno.env.get('RESEND_API_KEY');
const remitente = Deno.env.get('SUBSCRIPTION_EMAIL_FROM');
const plantillaPago = Deno.env.get('RESEND_PAYMENT_CONFIRMED_TEMPLATE_ID')?.trim();
const plantillaPagoFallido = Deno.env.get('RESEND_PAYMENT_FAILED_TEMPLATE_ID')?.trim();
const usuarioPrueba = Deno.env.get('PADDLE_SANDBOX_USER_ID');
const entorno =
  PADDLE_API_BASE === 'https://api.paddle.com'
    ? 'production'
    : PADDLE_API_BASE === 'https://sandbox-api.paddle.com'
      ? 'sandbox'
      : null;
const vencimiento = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'America/Bogota',
});

/** Arma el contenido de UN aviso reclamado: texto con fecha para vencimiento, o plantilla del proveedor para pago y pago fallido.
 *  Ej: 'vencimiento' con fecha_fin → texto con la fecha en hora de Bogotá; 'pago_fallido' sin plantilla configurada → lanza 'plantilla_no_configurada' y el aviso cuenta como fallido para reintentar. */
async function mensaje(correo: Correo, admin: ReturnType<typeof clienteAdmin>) {
  const modulos = correo.modulos
    .map((m) => (m === 'flow' ? 'Civil Flow' : 'Civil Manager'))
    .join(' y ');
  if (correo.tipo === 'vencimiento' && correo.fecha_fin) {
    // Renovación en el origen de app (APP_URL; en ensayo cae a SITE_URL). El enlace histórico
    // www/raíz a /pricing sigue válido para pagos iniciados allí, pero el correo nuevo emite app.
    return {
      subject: `Tu acceso a ${modulos} vence pronto`,
      text: `Tu acceso a ${modulos} vence el ${vencimiento.format(new Date(correo.fecha_fin))} (hora de Bogotá). Si quieres seguir usando el módulo, puedes renovar en ${APP_URL}/pricing. La renovación es manual.`,
    };
  }
  const plantilla = correo.tipo === 'pago_fallido' ? plantillaPagoFallido : plantillaPago;
  if (correo.tipo === 'pago_fallido' && !plantilla) throw new Error('plantilla_no_configurada');
  if (plantilla && correo.tipo !== 'vencimiento') {
    const { data: registro, error: errorRegistro } = await admin
      .from('app_subscription_emails')
      .select('user_id')
      .eq('clave', correo.clave)
      .single();
    if (errorRegistro) throw new Error('lectura_correo');

    const { data: perfil, error: errorPerfil } = await admin
      .from('cf_perfiles')
      .select('nombre')
      .eq('id', registro.user_id)
      .maybeSingle();
    if (errorPerfil) throw new Error('lectura_perfil');

    return {
      template: {
        id: plantilla,
        variables: {
          NOMBRE: perfil?.nombre?.trim() || 'cliente de CivilCardex',
          MODULOS: modulos,
          REFERENCIA: correo.referencia,
          /* Destinos nuevos en app; la plantilla externa puede usarlos o seguir con /perfil (alias válido de /proyectos en app). */
          PRICING_URL: `${APP_URL}/pricing`,
          PERFIL_URL: `${APP_URL}/proyectos`,
        },
      },
    };
  }
  return {
    subject: `Pago confirmado para ${modulos}`,
    /* Pago confirmado → /proyectos en app. El cliente (WelcomePage/EstadoPago) aún emite /perfil:
     * se aceptan ambas, /perfil es alias de /proyectos y sigue servido en el origen de app. */
    text: `Confirmamos tu pago para ${modulos}. Referencia: ${correo.referencia}. Puedes acceder a tus módulos en ${APP_URL}/proyectos.`,
  };
}

/** El estado LOCAL puede irse detrás del webhook: un pago rechazado y luego capturado
 *  seguiría 'pendiente' aquí. Antes de enviar el aviso se pregunta a Paddle por el txn_id.
 *  transactions.get() devuelve la ENTIDAD: el status está en el nivel superior.
 *  Estados documentados: paid/completed = cobrado; failed/canceled/past_due = rechazo
 *  (past_due = cobro automático no acreditado); billed/draft/ready = factura emitida o
 *  intento en curso SIN cobro confirmado → no se cierra como exitoso ni se avisa todavía.
 *  true = ya se cobró (no enviar); false = rechazo confirmado; null = no confirmado (reintentar). */
async function pagoCapturado(
  correo: Correo,
  admin: ReturnType<typeof clienteAdmin>,
): Promise<boolean | null> {
  if (!paddle || !correo.referencia) return null;
  const { data: pago, error } = await admin
    .from('app_pagos')
    .select('txn_id, paddle_entorno')
    .eq('referencia', correo.referencia)
    .maybeSingle();
  if (error || !pago?.txn_id) return null;
  try {
    const txn = await paddle.transactions.get(pago.txn_id);
    const estado = String(txn.status ?? '').toLowerCase();
    if (['paid', 'completed', 'captured'].includes(estado)) return true;
    if (['failed', 'canceled', 'past_due'].includes(estado)) return false;
    return null; // billed/draft/ready/desconocido: sin cobro ni rechazo confirmados
  } catch {
    return null;
  }
}

/** Cierra un aviso de pago fallido SIN enviarlo y con el motivo en detalle: la fila deja
 *  de reclamarse (enviado_en not null) y queda como rastro auditable. Ej: el webhook de
 *  pago llegó tarde, la orden ya está aprobada → proveedor_id 'cobro_exitoso'. */
async function cerrarAviso(
  correo: Correo,
  admin: ReturnType<typeof clienteAdmin>,
  proveedorId: string,
): Promise<void> {
  const { error, data } = await admin
    .from('app_subscription_emails')
    .update({
      enviado_en: new Date().toISOString(),
      proveedor_id: proveedorId,
      detalle: { motivo: 'cobro_exitoso' },
    })
    .eq('clave', correo.clave)
    .eq('intentos', correo.intentos)
    .select('clave')
    .single();
  if (error || !data) throw new Error('registro_no_actualizado');
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'metodo_no_permitido' }, 405, req);
  const token = encoder.encode(req.headers.get('X-Subscription-Email-Secret') ?? '');
  const esperado = encoder.encode(cronSecret ?? '');
  if (!cronSecret || token.length !== esperado.length || !timingSafeEqual(token, esperado)) {
    return json({ error: 'no_autorizado' }, 401, req);
  }
  if (!apiKey || !remitente || !entorno || (entorno === 'sandbox' && !usuarioPrueba)) {
    return json({ error: 'correo_no_configurado' }, 503, req);
  }
  const admin = clienteAdmin();
  // Barrido previo: los avisos de pago fallido que salieron de su ventana de reintento
  // (o cuyo pago ya no está pendiente) quedan CERRADOS con rastro (proveedor_id +
  // detalle) en vez de expirar en silencio. No aborta el envío si falla.
  const { error: errBarrido, data: cerrados } = await admin.rpc('cerrar_avisos_agotados');
  if (errBarrido) {
    console.error('subscription-emails: barrido de avisos agotados falló', errBarrido.code);
  } else if (typeof cerrados === 'number' && cerrados > 0) {
    console.warn('subscription-emails: avisos agotados cerrados:', cerrados);
  }
  const { data, error } = await admin.rpc('reclamar_correos_suscripcion', {
    p_entorno: entorno,
    p_usuario_prueba: entorno === 'sandbox' ? usuarioPrueba : null,
    ...(plantillaPagoFallido ? { p_incluir_fallidos: true } : {}),
  });
  if (error) {
    console.error('subscription-emails: no se pudo reservar el lote', error.code);
    return json({ error: 'lectura_correos' }, 503, req);
  }

  let enviados = 0;
  let fallidos = 0;
  for (const correo of (data ?? []) as Correo[]) {
    try {
      const contenido = await mensaje(correo, admin);
      if (correo.tipo === 'pago_fallido') {
        const { data: pago, error } = await admin
          .from('app_pagos')
          .select('estado')
          .eq('referencia', correo.referencia)
          .maybeSingle();
        if (error) throw new Error('lectura_pago');
        // El pago ya se capturó (el webhook llegó tarde): cerrar el aviso con el motivo
        // en detalle para no volver a revisarlo cada 5 min — UN rechazo = a lo sumo UN
        // correo, aunque el cobro entre después.
        if (pago?.estado === 'aprobado') {
          await cerrarAviso(correo, admin, 'cobro_exitoso');
          continue;
        }
        if (pago?.estado !== 'pendiente') continue; // revision/anulada: el barrido lo cierra
        const capturado = await pagoCapturado(correo, admin);
        if (capturado === true) {
          // Flip tardío confirmado contra Paddle: cerrar el aviso igual que arriba.
          await cerrarAviso(correo, admin, 'cobro_exitoso');
          continue;
        }
        if (capturado === null) continue; // consulta inconclusa: el reintento lo resuelve
        // Rechazo confirmado (status failed/canceled + orden pendiente): enviar UN aviso.
      }
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `civilcardex/${entorno}/${correo.clave}`,
        },
        body: JSON.stringify({ ...contenido, from: remitente, to: [correo.email] }),
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) throw new Error(`proveedor_http_${response.status}`);
      const { id } = await response.json();
      if (typeof id !== 'string' || !id) throw new Error('respuesta_sin_identificador');
      const { error: persistencia, data: actualizado } = await admin
        .from('app_subscription_emails')
        .update({ enviado_en: new Date().toISOString(), proveedor_id: id })
        .eq('clave', correo.clave)
        .eq('intentos', correo.intentos)
        .select('clave')
        .single();
      if (persistencia || !actualizado) throw new Error('registro_no_actualizado');
      enviados++;
    } catch (err) {
      fallidos++;
      const codigo = err instanceof Error ? err.message : '';
      console.error(
        'subscription-emails: correo pendiente',
        correo.clave,
        /^proveedor_http_\d{3}$/.test(codigo) ? codigo : 'error_de_envio_o_registro',
      );
    }
  }
  return json({ enviados, fallidos }, fallidos > 0 ? 503 : 200, req);
});
