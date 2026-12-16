import { defineConfig, devices } from '@playwright/test';

/**
 * E2E (end-to-end, extremo a extremo) mínimo (caminos críticos) con Playwright + Chromium.
 * Playwright reserva 5200, 5201 y 5202 para www, app y docs. Evitamos reutilizar
 * otro Vite que pudiera tener destinos de producción.
 */
export default defineConfig({
  // Specs en e2e/: public (rutas públicas), auth (solo con credenciales en env) y checkout-mock.
  testDir: 'e2e',
  // Cada test independiente: los 7 rutas públicas corren en paralelo en su propio contexto.
  fullyParallel: true,
  // 90s por test: el server de DEV (vite) compila módulos AL VUELO — la primera visita a una
  // ruta pesada (xlsx, three, jspdf como ES modules) puede tardar más del default de 30s.
  timeout: 90_000,
  forbidOnly: !!process.env.CI,
  // 1 reintento SOLO en CI: un blurp de red en el runner no pinta el job de rojo.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    launchOptions: {
      args: [
        '--host-resolver-rules=MAP civilcardex.com ~NOTFOUND, MAP *.civilcardex.com ~NOTFOUND',
      ],
    },
    baseURL: 'http://localhost:5200',
    // Trazas al reintentar: el video/trace del segundo intento cuenta la historia del fallo.
    trace: 'on-first-retry',
  },
  projects: [
    {
      // Escritorio: corre TODAS las specs (public + auth + checkout-mock).
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } },
    },
    {
      // Móvil 390×844: SOLO el spec público (cargar rutas + sin scroll horizontal).
      name: 'movil',
      testMatch: /public\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: ['www', 'app', 'docs'].map((target, i) => ({
    command: `npm run dev -- --port ${5200 + i} --strictPort`,
    url: `http://localhost:${5200 + i}`,
    // Credenciales de Paddle "de munición de prueba" para el server de dev: bastan para que
    // cargarPaddle() pase su validación de entorno/token; el overlay REAL lo simula el
    // fixture de purchaseJourney (window.PaddleBillingV1) y ningún spec abre un cobro.
    // CI define VITE_SUPABASE_*/VITE_SUSCRIPCIONES a nivel de job; estas dos no dependen
    // de secretos y faltaban ahí.
    env: {
      VITE_SITE_TARGET: target,
      VITE_E2E_LOCAL: 'true',
      VITE_PADDLE_ENVIRONMENT: 'sandbox',
      VITE_PADDLE_CLIENT_TOKEN: 'test_e2e_paddle_stub',
    },
    reuseExistingServer: false,
    timeout: 120_000,
  })),
});
