import { expect, test } from '@playwright/test';

test.use({ baseURL: 'http://localhost:5201' });
import { aceptarBannerCookies } from './helpers';

/**
 * RECORRIDO E2E del pago (ronda 2 de suscripciones/pagos) con sesión falsa, sin red externa:
 *   visitante en /pricing (módulo REAL de la app sobre el fixture purchase.html)
 *   → elige 2 módulos a semestral
 *   → «Inicia sesión y paga» guarda el borrador en localStorage y manda a /login
 *   → login simulado (recarga con sesión) → /pricing restaura la selección con precio confirmado
 *   → «Pagar ahora»: crear-checkout simulado + Paddle.js simulado (window.PaddleBillingV1 —
 *     initializePaddle de @paddle/paddle-js reutiliza esa global si existe: sin CDN ni overlay)
 *   → orden viva en localStorage + banner «Verificando» con la referencia
 *   → RECARGA: la orden sobrevive (sin ?ref= en el URL)
 *   → el «webhook» confirma (estado aprobado en el stub) + vuelta de successUrl (?ref=)
 *   → «¡Pago aprobado!» con módulos y «Activo hasta», URL limpia y orden resuelta (borrada).
 *
 * El tramo con login REAL contra Supabase queda anotado en e2e/checkout-mock.spec.ts (R2).
 */

const REFERENCIA = 'REF-E2E-1';
const TRANSACTION_ID = 'txn_01e2etest00000000000000000';

test('visitante elige plan, paga, la orden sobrevive la recarga y se confirma con URL limpia', async ({
  page,
  baseURL,
}) => {
  const origen = new URL(baseURL!).origin;
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === origen ? route.continue() : route.abort(),
  );
  // Paddle.js simulado ANTES de cualquier módulo de la app.
  await page.addInitScript(() => {
    (window as unknown as { PaddleBillingV1?: unknown }).PaddleBillingV1 = {
      Environment: { set() {} },
      Initialized: true,
      Update() {},
      Checkout: {
        open(opciones: Record<string, unknown>) {
          (window as unknown as Record<string, unknown>).__e2ePaddleAbierto = opciones;
        },
      },
    };
  });

  await page.goto('/e2e/purchase.html');
  await aceptarBannerCookies(page);

  // 1) Visitante: ve la página de planes real y elige 2 módulos a semestral.
  // (Sin selección el botón es «Pagar ahora» deshabilitado; al elegir, el visitante ve el
  // aria-label «Inicia sesión para pagar» que anula su texto visible.)
  await page.getByRole('button', { name: /^semestral/i }).click();
  for (const nombre of ['Civil Flow', 'Civil Manager']) {
    await page
      .locator('[role="checkbox"]')
      .filter({ has: page.getByRole('heading', { name: nombre, exact: true }) })
      .click();
  }
  const botonPagar = page.getByRole('button', { name: /Inicia sesión para pagar/ });
  await expect(botonPagar).toBeEnabled({ timeout: 20_000 }); // precio confirmado por la BD simulada

  // 2) «Inicia sesión y paga»: borrador guardado (sobrevive al login) y navegación a /login.
  await botonPagar.click();
  const borrador = await page.evaluate(() => localStorage.getItem('civilflow_pedido_pendiente'));
  expect(borrador).toContain('flow');
  expect(borrador).toContain('manage');
  expect(borrador).toContain('semestral');
  await expect(page).toHaveURL(/\/login$/);

  // 3) Login simulado → recarga con sesión → /pricing restaura el pedido con precio confirmado.
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/purchase\.html$/);
  await expect(page.getByText('Recuperamos tu pedido')).toBeVisible({ timeout: 20_000 });
  const pagarAhora = page.getByRole('button', { name: 'Pagar ahora' });
  await expect(pagarAhora).toBeEnabled(); // obtener_catalogo confirmó → sin «precio de referencia»
  await expect(page.getByText(/precio de referencia/)).toHaveCount(0);

  // 4) Pagar: crear-checkout simulado + Paddle.js simulado.
  await pagarAhora.click();
  await expect
    .poll(() => page.evaluate(() => window.__e2ePaddleAbierto), { timeout: 20_000 })
    .toBeTruthy();
  const abierto = (await page.evaluate(() => window.__e2ePaddleAbierto))!;
  expect(abierto.transactionId).toBe(TRANSACTION_ID);
  // H-02: la primera llamada recibió 409 creacion_en_curso y el modal reintentó solo.
  expect((await page.evaluate(() => window.__e2eCheckoutPedidos))?.length).toBe(2);
  // El successUrl lleva ?ref= hacia /welcome (la vuelta que ahora muestra el estado aquí mismo).
  const settings = abierto.settings as { successUrl?: string };
  expect(settings?.successUrl).toContain('/welcome?ref=');

  const pedidoCheckout = (await page.evaluate(() => window.__e2eCheckoutPedidos))?.[0] as {
    modulos?: string[];
    periodo?: string;
  };
  expect(pedidoCheckout?.modulos).toEqual(['flow', 'manage']);
  expect(pedidoCheckout?.periodo).toBe('semestral');

  // 5) Orden viva en localStorage + banner «Verificando» con la referencia; borrador fuera.
  // La orden se guarda AISLADA POR CUENTA (clave civilflow_pago_pendiente_<userId>, A-03):
  // se busca la referencia en cualquier clave, no solo en la base histórica.
  const orden = await page.evaluate((ref) => {
    for (let i = 0; i < localStorage.length; i++) {
      const valor = localStorage.getItem(localStorage.key(i)!);
      if (valor?.includes(ref)) return valor;
    }
    return null;
  }, REFERENCIA);
  expect(orden).toContain(REFERENCIA);
  const banner = page.locator('[data-estado-pago]');
  await expect(banner).toHaveAttribute('data-estado-pago', 'verificando', { timeout: 20_000 });
  await expect(banner).toContainText(REFERENCIA);
  await expect(banner).toContainText(/Verificando tu pago/);
  await expect(page.getByText('Preparando tu compra')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('civilflow_pedido_pendiente'))).toBeNull();

  // 6) RECARGA: la orden sigue visible desde localStorage (sin ?ref= en el URL).
  await page.reload();
  await expect(page.locator('[data-estado-pago]')).toContainText(REFERENCIA, { timeout: 20_000 });
  await expect(page.locator('[data-estado-pago]')).toContainText(/Verificando tu pago/);

  // Botón manual «Volver a consultar» (no hay que esperar los 15 s del sondeo).
  await page.getByRole('button', { name: 'Volver a consultar' }).click();
  await expect(page.locator('[data-estado-pago]')).toContainText(/Verificando tu pago/);

  // 7) El webhook confirma en el server simulado y llega la vuelta de successUrl (?ref=).
  await page.evaluate(() => sessionStorage.setItem('fixture-e2e-estado-pago', 'aprobado'));
  await page.goto(`/e2e/purchase.html?ref=${REFERENCIA}`);
  const bannerFinal = page.locator('[data-estado-pago]');
  await expect(bannerFinal).toHaveAttribute('data-estado-pago', 'aprobado', { timeout: 20_000 });
  await expect(bannerFinal).toContainText('¡Pago aprobado!');
  await expect(bannerFinal).toContainText('Civil Flow');
  await expect(bannerFinal).toContainText('Civil Manager');
  await expect(bannerFinal).toContainText(/Activo hasta/);

  // 8) URL limpia (el ?ref= se borró AL RESOLVER) y orden local resuelta (borrada en su clave por cuenta).
  await expect(page).toHaveURL(/\/pricing$/);
  const ordenFinal = await page.evaluate((ref) => {
    for (let i = 0; i < localStorage.length; i++) {
      const valor = localStorage.getItem(localStorage.key(i)!);
      if (valor?.includes(ref)) return valor;
    }
    return null;
  }, REFERENCIA);
  expect(ordenFinal).toBeNull();
});
