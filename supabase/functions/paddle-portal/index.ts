// paddle-portal — edge function Paddle Billing (Supabase Edge).
//
// Abre la sesión del portal de facturación de Paddle para el TITULAR autenticado.
// Contrato con el cliente (perfil → "Gestionar facturación"):
//   200: { url }  ·  404: { error: 'sin_facturacion' }  ·  403: { error: 'correo_no_verificado' }
//
// Elección del cliente de facturación (ronda pagos 2026-12-03 — ANTES era por EMAIL,
// lo que cruzaba titulares cuando dos cuentas compartían el correo de factura, y
// tenía un fallback por último pago que no filtraba entorno):
//   (a) clientes vinculados al titular: app_paddle_customers.user_id = user.id en el
//       entorno de la pasarela. El vínculo lo establece confirmar_pago_paddle SOLO desde
//       un pago aprobado (y el backfill de 20261203000003 para los históricos). Si hay
//       varios → el del pago aprobado más reciente.
//   (b) sin vínculo → 404 'sin_facturacion' (SIN fallback por correo).
// La autoridad es el vínculo titular↔customer: el correo de factura puede diferir del
// de login, así que solo se valida que el cliente exista en el entorno (paddle.customers
// .get) y se conserva la validación de host/entorno de la URL del portal.

import { clienteAdmin, clienteUsuario, json, preflight } from '../_shared/payment_utils.ts';
import { ApiError, entornoPaddle, paddle } from '../_shared/paddleSdk.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return preflight(req);
  if (req.method !== 'POST') return json({ error: 'metodo_no_permitido' }, 405, req);

  const {
    data: { user },
  } = await clienteUsuario(req).auth.getUser();
  if (!user) return json({ error: 'no_autenticado' }, 401, req);
  if (!user.email || !user.email_confirmed_at)
    return json({ error: 'correo_no_verificado' }, 403, req);
  if (!paddle) return json({ error: 'portal_no_configurado' }, 503, req);

  try {
    const admin = clienteAdmin();
    // (a) Clientes de facturación vinculados al titular EN ESTE entorno.
    const { data: vinculados, error: errorVinculos } = await admin
      .from('app_paddle_customers')
      .select('customer_id, ultimo_evento_en')
      .eq('user_id', user.id)
      .eq('entorno', entornoPaddle)
      .order('ultimo_evento_en', { ascending: false });
    if (errorVinculos) throw errorVinculos;
    const ids = (vinculados ?? [])
      .map((v) => v.customer_id)
      .filter((id): id is string => typeof id === 'string' && /^ctm_[a-z0-9]{26}$/.test(id));
    // (b) Sin vínculo no hay portal: un correo coincidente NO autoriza (podría ser la
    //     factura de otro titular).
    if (ids.length === 0) return json({ error: 'sin_facturacion' }, 404, req);

    // Varios clientes → gana el del pago aprobado más reciente (el más probable que el
    // titular quiera gestionar). Sin pago aprobado → el vinculado más nuevo.
    const { data: pago, error: errorPago } = await admin
      .from('app_pagos')
      .select('paddle_customer_id')
      .eq('user_id', user.id)
      .eq('estado', 'aprobado')
      .in('paddle_customer_id', ids)
      .order('aprobado_at', { ascending: false, nullsFirst: false })
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (errorPago) throw errorPago;
    const customerId = ids.includes(pago?.paddle_customer_id ?? '')
      ? (pago?.paddle_customer_id as string)
      : ids[0];

    // Validación RELAJADA: el cliente debe existir en el entorno configurado, pero el
    // correo de factura NO tiene que coincidir con el de login (la autoridad es el
    // vínculo titular↔customer del espejo).
    const cliente = await paddle.customers.get(customerId);
    if (cliente.id !== customerId) {
      return json({ error: 'sin_facturacion' }, 404, req);
    }

    const { data: suscripciones, error: errorSubs } = await admin
      .from('app_paddle_subscriptions')
      .select('subscription_id')
      .eq('customer_id', customerId)
      .eq('entorno', entornoPaddle)
      .in('estado', ['active', 'trialing', 'paused', 'past_due'])
      .order('ultimo_evento_en', { ascending: false })
      .limit(25);
    if (errorSubs) throw errorSubs;
    const sesion = await paddle.customerPortalSessions.create(
      customerId,
      suscripciones?.map(({ subscription_id }) => subscription_id),
    );
    const url = new URL(sesion.urls.general.overview ?? '');
    const host =
      entornoPaddle === 'sandbox'
        ? 'sandbox-customer-portal.paddle.com'
        : 'customer-portal.paddle.com';
    if (
      sesion.customerId !== customerId ||
      url.origin !== `https://${host}` ||
      url.username ||
      url.password
    ) {
      throw new Error('URL de portal inválida');
    }
    return json({ url: url.href }, undefined, req);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return json({ error: 'sin_facturacion' }, 404, req);
    }
    console.error(
      'paddle-portal:',
      error instanceof Error ? error.message : 'error de facturación',
    );
    return json({ error: 'portal_no_disponible' }, 502, req);
  }
});
