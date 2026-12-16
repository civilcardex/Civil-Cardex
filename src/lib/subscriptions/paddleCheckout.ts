import type { CheckoutSettings, Paddle } from '@paddle/paddle-js';
import { marcarNavInterna } from '../../utils/internalNavigation.ts';

const ajustesCheckout = {
  displayMode: 'overlay',
  variant: 'one-page',
  locale: 'es',
  showAddDiscounts: false,
} satisfies CheckoutSettings;

let inicializacion: Promise<Paddle> | undefined;

/**
 * Carga e inicializa Paddle.js una sola vez por sesión (singleton; si falla limpia la promesa para permitir reintentar).
 * Lanza `Error` si `VITE_PADDLE_ENVIRONMENT` no es `'sandbox' | 'production'` o si `VITE_PADDLE_CLIENT_TOKEN` no lleva el prefijo esperado (`test_` / `live_`).
 * Ej: `const paddle = await cargarPaddle()`.
 */
export function cargarPaddle(): Promise<Paddle> {
  inicializacion ??= inicializar().catch((error: unknown) => {
    inicializacion = undefined;
    throw error;
  });
  return inicializacion;
}

/** Valida el entorno y el token de Paddle antes de inicializar (entorno `sandbox`|`production` y prefijo `test_`|`live_` acorde): cualquier desajuste lanza Error, sin abrir un checkout con credenciales del otro entorno. */
async function inicializar(): Promise<Paddle> {
  const environment = import.meta.env.VITE_PADDLE_ENVIRONMENT;
  const token = import.meta.env.VITE_PADDLE_CLIENT_TOKEN;
  if (environment !== 'sandbox' && environment !== 'production') {
    throw new Error('VITE_PADDLE_ENVIRONMENT debe ser sandbox o production.');
  }
  const prefijo = environment === 'sandbox' ? 'test_' : 'live_';
  if (typeof token !== 'string' || !token.startsWith(prefijo) || token.length <= prefijo.length) {
    throw new Error('VITE_PADDLE_CLIENT_TOKEN no corresponde al entorno de Paddle.');
  }

  const { initializePaddle } = await import('@paddle/paddle-js');
  const paddle = await initializePaddle({
    environment,
    token,
    eventCallback: (event) => {
      if (event.name === 'checkout.completed') marcarNavInterna();
    },
    checkout: { settings: { ...ajustesCheckout, successUrl: urlDeBienvenida() } },
  });
  if (!paddle) throw new Error('Paddle.js no pudo inicializarse.');
  return paddle;
}

/** Vuelta de Paddle en el MISMO origen que inició la compra (www o app): `window.location.origin` + `/welcome`, con `?ref=` solo si hay referencia. Ej: en app → `https://app.civilcardex.com/welcome?ref=REF-42`. */
export function urlDeBienvenida(referencia?: string): string {
  const url = new URL('/welcome', window.location.origin);
  if (referencia) url.searchParams.set('ref', referencia);
  return url.href;
}

/**
 * Abre el overlay de Paddle para la transacción calculada en servidor y adjunta `referencia` en `successUrl` (`/welcome?ref=...`)
 * para que la pantalla de vuelta consulte `verificarPago`. Ej: `abrirCheckout(paddle, 'txn_01...', 'REF-42', 'ana@x.com')`.
 */
export function abrirCheckout(
  paddle: Paddle,
  transactionId: string,
  referencia: string,
  email?: string,
): void {
  paddle.Checkout.open({
    transactionId,
    settings: { ...ajustesCheckout, successUrl: urlDeBienvenida(referencia) },
    ...(email ? { customer: { email } } : {}),
  });
}
