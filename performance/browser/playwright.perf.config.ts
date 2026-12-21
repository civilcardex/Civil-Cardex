import { defineConfig, devices } from '@playwright/test';

/**
 * Perfil de rendimiento en NAVEGADOR (Playwright + Chromium) para performance/browser.
 * Aislado a propósito: Vite local en 5300 con VITE_E2E_LOCAL=true, sin Supabase ni Paddle,
 * y el visor abre la aplicación local sin sesión ni acceso a
 * producción. Ej: bunx playwright test -c performance/browser/playwright.perf.config.ts
 */
export default defineConfig({
  // Specs en performance/browser/tests (relativo a este archivo).
  testDir: 'tests',
  // Mediciones: un test a la vez, sin vecinos robando CPU.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5300',
    trace: 'off',
    video: 'off',
    launchOptions: {
      // Mismo cinturón de aislamiento que playwright.config.ts: nada resuelve a producción.
      // --expose-gc: los ciclos abrir/cerrar del PDF fuerzan GC para que la liberación de
      // memoria sea observable (sin esto, performance.memory es solo informativa).
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost', '--js-flags=--expose-gc'],
    },
  },
  projects: [
    {
      name: 'chromium-perf',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: 'npm run dev -- --port 5300 --strictPort',
    url: 'http://localhost:5300',
    env: {
      VITE_E2E_LOCAL: 'true',
      VITE_SITE_TARGET: 'app',
      VITE_SUPABASE_URL: 'http://127.0.0.1:1',
      VITE_SUPABASE_ANON_KEY: 'local-perf-placeholder',
      VITE_SUSCRIPCIONES: 'false',
    },
    // Nunca reutiliza un server ajeno: si 5300 está ocupado, falla en vez de medir contra otro.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
