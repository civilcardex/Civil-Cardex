// Utilidades compartidas de las funciones de pago y avisos (Paddle Billing): checkout, verificación, webhook, portal y correos de suscripción.
// Deno: import con ruta relativa '../_shared/payment_utils.ts'.

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

export const PADDLE_API_KEY = Deno.env.get('PADDLE_API_KEY') ?? '';
export const PADDLE_WEBHOOK_SECRET = Deno.env.get('PADDLE_WEBHOOK_SECRET') ?? '';
// Elegir el entorno explícitamente junto con la clave y el secreto de ese entorno.
export const PADDLE_API_BASE = Deno.env.get('PADDLE_API_BASE');
const PADDLE_SANDBOX_USER_ID = Deno.env.get('PADDLE_SANDBOX_USER_ID');

/** En sandbox (entorno de pruebas) solo la cuenta de pruebas configurada puede pagar y obtener acceso; en producción pasa cualquiera.
 *  Ej: base de sandbox con otra cuenta → false; base de producción → true. */
export function usuarioPaddlePermitido(userId: unknown): boolean {
  return (
    PADDLE_API_BASE === 'https://api.paddle.com' ||
    (PADDLE_API_BASE === 'https://sandbox-api.paddle.com' &&
      typeof userId === 'string' &&
      userId !== '' &&
      userId === PADDLE_SANDBOX_USER_ID)
  );
}

/** Acepta solo si la clave API pertenece al mismo entorno que la URL base configurada.
 *  Ej: URL base de producción con clave de producción → true; URL base de sandbox con clave de producción → false. */
export function paddleConfigurado(): boolean {
  return (
    (PADDLE_API_BASE === 'https://sandbox-api.paddle.com' &&
      PADDLE_API_KEY.startsWith('pdl_sdbx_apikey_')) ||
    (PADDLE_API_BASE === 'https://api.paddle.com' && PADDLE_API_KEY.startsWith('pdl_live_apikey_'))
  );
}

/** URL base del sitio para volver tras el checkout (secret/env Deno SITE_URL). Ej: sin configurarla → https://civilcardex.com. */
export const SITE_URL = (Deno.env.get('SITE_URL') ?? 'https://civilcardex.com').replace(/\/+$/, '');

/** Orígenes CivilCardex autorizados en conjunto (raíz y www históricos + app para pagos/correos en app.civilcardex.com). */
const DOMINIOS_CIVILCARDEX = [
  'https://civilcardex.com',
  'https://www.civilcardex.com',
  'https://app.civilcardex.com',
];

/** Origen de app para enlaces de correos (secret/env Deno APP_URL). Si no se define y SITE_URL
 *  es un dominio CivilCardex → https://app.civilcardex.com; si SITE_URL es de ensayo (staging/local),
 *  los enlaces de ensayo caen a SITE_URL y nunca apuntan a producción. */
export const APP_URL =
  Deno.env.get('APP_URL')?.replace(/\/+$/, '') ??
  (DOMINIOS_CIVILCARDEX.includes(SITE_URL) ? 'https://app.civilcardex.com' : SITE_URL);

/** Orígenes extra permitidos además de SITE_URL (secret opcional CORS_DEV_ORIGINS,
 *  separados por coma). Ej: `http://localhost:5173,https://civilcardex.pages.dev`. */
const DEV_ORIGINS = (Deno.env.get('CORS_DEV_ORIGINS') ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
/* app, www y raíz quedan autorizados siempre (convivencia R1a/R1b), además de SITE_URL. */
const ORIGENES_PERMITIDOS = new Set([SITE_URL, APP_URL, ...DOMINIOS_CIVILCARDEX, ...DEV_ORIGINS]);

/** Cabeceras CORS (Cross-Origin Resource Sharing, compartir recursos entre orígenes) para llamadas desde el navegador.
 *  Refleja el Origin solo si está en la lista de confianza; a los demás devuelve SITE_URL y el navegador bloquea la lectura — sin '*' aunque la función exija JWT (JSON Web Token, credencial de la cuenta en Authorization).
 *  Las llamadas servidor a servidor (webhook y correos) no envían Origin y reciben SITE_URL, inofensivo porque no hay navegador. */
export function corsHeaders(req?: Request): Record<string, string> {
  const origin = req?.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ORIGENES_PERMITIDOS.has(origin) ? origin : SITE_URL,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  };
}

export function preflight(req?: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

/** Respuesta JSON estándar (con CORS — el navegador la necesita también en errores). */
export function json(body: unknown, status = 200, req?: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...corsHeaders(req),
    },
  });
}

/** Cliente con la identidad de la cuenta que llama, tomada de su encabezado Authorization: confirma la sesión y lee solo lo que los permisos de esa cuenta permiten.
 *  Ej: petición de la cuenta A → sus lecturas quedan limitadas a lo permitido para A por RLS (Row Level Security, seguridad por fila en la Base de Datos). */
export function clienteUsuario(req: Request): SupabaseClient {
  return createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
}

/** Cliente service-role (rol total de servicio en la Base de Datos): no representa a ninguna cuenta.
 *  Úsalo solo comprobando titular, referencia y alcance antes de leer o escribir, o delegando en una RPC (función en la Base de Datos invocada a distancia) con candados propios. */
export function clienteAdmin(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
}
