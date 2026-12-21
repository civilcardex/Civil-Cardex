import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * Resiliencia en el NAVEGADOR (Chromium): offline (context.setOffline), localStorage
 * lleno (relleno hasta QuotaExceededError) y 500/429 del mock (page.route, nunca
 * staging/Supabase real). Verifica que la UI NO pinta errores falsos: solo
 * rollback/banner, cero pageerrors sin capturar.
 *
 * NO cubre: IndexedDB real, Supabase/Postgres real, RLS, edge functions, Paddle ni
 * latencia de red real (eso requiere staging). La cuota rellena es aproximada
 * (~5 MB de localStorage en Chromium, configurable por navegador).
 */

interface BorradorResultado {
  ok: boolean;
  estado: string;
  banner: string;
  borradorAnteriorIntacto: boolean;
}

// Las funciones no se pueden serializar fuera de page.evaluate: cada llamada entra
// al contexto de la página directamente.
async function saveDraft(page: Page, clave: string, valor: string): Promise<BorradorResultado> {
  return page.evaluate(
    ([c, v]) =>
      (
        window as unknown as {
          __resilienceHarness: { saveDraft: (k: string, val: string) => BorradorResultado };
        }
      ).__resilienceHarness.saveDraft(c, v),
    [clave, valor],
  );
}

async function pushDraft(page: Page, clave: string, valor: string): Promise<BorradorResultado> {
  return page.evaluate(
    ([c, v]) =>
      (
        window as unknown as {
          __resilienceHarness: {
            pushDraft: (k: string, val: string) => Promise<BorradorResultado>;
          };
        }
      ).__resilienceHarness.pushDraft(c, v),
    [clave, valor],
  );
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // Semilla: un borrador "anterior" bueno que el rollback debe conservar.
    try {
      localStorage.setItem('perf-resilience-anterior', 'valor-anterior-bueno');
    } catch {
      /* ignore */
    }
  });
  await page.goto('/performance/browser/resilience.html');
  await page.waitForFunction(() => '__resilienceHarness' in window);
});

test('offline: el envío se encola localmente, sin pageerrors', async ({ page, context }) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  await context.setOffline(true);
  const r = await pushDraft(page, '/perf-save', 'borrador-offline');
  expect(r.estado).toBe('offline-encolado');
  expect(r.banner).toContain('offline');
  await context.setOffline(false);
  expect(errores, 'sin pageerrors sin capturar').toEqual([]);
});

test('localStorage lleno: QuotaExceededError dispara rollback, el anterior queda intacto', async ({
  page,
}) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  // Relleno hasta QuotaExceededError real.
  const lleno = await page.evaluate(() => {
    const bloque = 'x'.repeat(1024);
    let n = 0;
    try {
      for (;;) {
        localStorage.setItem(`perf-relleno-${n++}`, bloque);
        if (n > 20000) return false;
      }
    } catch {
      return true;
    }
  });
  expect(lleno, 'se alcanzó QuotaExceededError real').toBe(true);
  // Valor grande (100 KB): el hueco que queda tras el relleno es < 1 KB, así que
  // excede la cuota sí o sí (un valor chico podría caber en el residuo).
  const r = await saveDraft(page, 'perf-borrador-nuevo', 'x'.repeat(100 * 1024));
  expect(r.estado).toBe('rollback-cuota');
  expect(r.banner).toContain('sin espacio');
  expect(r.borradorAnteriorIntacto).toBe(true);
  expect(errores, 'sin pageerrors sin capturar').toEqual([]);
});

test('500 y 429 del mock: banner de reintento, sin pageerrors (rollback, no crash)', async ({
  page,
}) => {
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  for (const [ruta, codigo, estado] of [
    ['**/perf-save-500', 500, 'error500'],
    ['**/perf-save-429', 429, 'rate429'],
  ] as const) {
    await page.route(ruta, (route) => route.fulfill({ status: codigo, body: 'mock' }));
    const r = await pushDraft(page, ruta.replace('**', ''), 'borrador');
    expect(r.estado).toBe(estado);
    expect(r.ok).toBe(false);
    expect(r.banner).not.toBe('');
    await page.unroute(ruta);
  }
  expect(errores, 'sin pageerrors sin capturar').toEqual([]);
});
