// verificar-pago — edge function Paddle Billing (Supabase Edge).
//
// Contrato con el cliente (PricingPage.tsx, vuelta del checkout ?ref=X):
//   body:  { referencia: string }
//   200:   { aprobado: boolean, estado: 'pendiente'|'aprobado'|'revision'|'anulada',
//            entorno: 'sandbox'|'production'|null }
//   error: { error: 'no_autenticado' | 'parametros_invalidos' } (401/400)
//
// La VERDAD de activación es paddle-webhook (transaction.paid → activar_suscripciones).
// Esta función es la consulta idempotente del cliente: mira la fila app_pagos
// PROPIA (referencia + user_id: defensa IDOR (que otra cuenta lea tu orden adivinando su referencia)) y reporta su estado + el entorno de
// pasarela de la orden (ronda pagos 2026-12-03: sandbox vs production, null = histórica
// de origen incierto). Ej: la referencia es de otra cuenta → responde { aprobado: false } igual que si no existiera (no revela estado ni entorno ajenos).
// Si el webhook aún no llegó, responde { aprobado: false } y el
// cliente muestra "verificación pendiente".

import { clienteAdmin, clienteUsuario, json, preflight } from '../_shared/payment_utils.ts';

Deno.serve(async (req: Request) => {
  // Preflight CORS (functions.invoke manda Authorization/apikey).
  if (req.method === 'OPTIONS') return preflight(req);
  if (req.method !== 'POST') return json({ error: 'metodo_no_permitido' }, 405, req);

  const supaUser = clienteUsuario(req);
  const {
    data: { user },
  } = await supaUser.auth.getUser();
  if (!user) return json({ error: 'no_autenticado' }, 401, req);

  let body: { referencia?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'parametros_invalidos' }, 400, req);
  }
  const referencia = typeof body.referencia === 'string' ? body.referencia.trim() : '';
  if (!referencia || referencia.length > 100) {
    return json({ error: 'parametros_invalidos' }, 400, req);
  }

  const admin = clienteAdmin();
  const { data: pago, error } = await admin
    .from('app_pagos')
    .select('estado, user_id, paddle_entorno')
    .eq('referencia', referencia)
    .single();
  if (error || !pago) return json({ aprobado: false }, undefined, req);

  // Defensa IDOR (referencia ajena): la referencia debe ser de la cuenta que consulta.
  if (pago.user_id !== user.id) return json({ aprobado: false }, undefined, req);

  return json(
    {
      aprobado: pago.estado === 'aprobado',
      estado: pago.estado,
      entorno: pago.paddle_entorno ?? null,
    },
    undefined,
    req,
  );
});
