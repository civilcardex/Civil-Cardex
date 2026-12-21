import { expect, test } from '@playwright/test';
import { guardarMedicion, headActual } from '../reference.ts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Rendimiento del VISOR PDF (variante harness, documentada): la ruta real
 * /flow/:id/dibujo (src/App.tsx → ELEMENTO_VISOR) vive bajo RequireModule 'flow' +
 * CivilFlowProviders y exige sesión + proyecto (Plans/ProjectContext desde Supabase/
 * storageService); sin login la app redirige a /login y el visor real NO es accesible.
 * Por eso este spec (a) verifica que sin auth la ruta real redirige a /login y
 * (b) mide la operación equivalente con pdfjs en harness: primer paint de la lámina
 * y FPS de zoom/pan sintético sobre el raster cacheado. Umbrales SUAVES +
 * no-regresión contra performance/baselines/browser-viewer.json. Actualizar solo con PERF_UPDATE=1.
 */

interface ViewerPerfResultado {
  navegador: string;
  bytes: number;
  paginas: number;
  cargaMs: number;
  primerPaintMs: number;
  zoomPan: { frames: number; segundos: number; fps: number };
  checksum: number;
  memoriaUsadaMiB?: number;
}

const aqui = path.dirname(fileURLToPath(import.meta.url));
const rutaBaseline = path.resolve(aqui, '../../baselines/browser-viewer.json');

// Umbrales SUAVES (orden de magnitud). La carga incluye arranque del worker ya
// calentado (ver viewerHarness.calentar); el primer paint es el render a canvas.
const UMBRALES = { cargaMs: 2000, primerPaintMs: 1000, zoomPanFpsMin: 30, heapMaxMiB: 1024 };
// No-regresión: carga/primerPaint ≤ 2×, FPS ≥ 0.7×.
const TOLERANCIA = { tiempoFactor: 2, fpsFactor: 0.7 };

test('ruta real del visor sin auth redirige a login (no accesible sin sesión)', async ({
  page,
}) => {
  await page
    .context()
    .route('**/*', (route) =>
      new URL(route.request().url()).origin === 'http://localhost:5300'
        ? route.continue()
        : route.abort(),
    );
  await page.goto('/flow/dibujo');
  // EntradaApp/RequireModule: sin sesión se va a /login. Si esto cambia (visor público), el
  // harness de abajo sigue válido pero el doc de README debe actualizarse.
  await page.waitForURL('**/login**', { timeout: 30_000 });
});

test('visor PDF harness: primer paint, zoom/pan y memoria', async ({ page }, testInfo) => {
  await page.goto('/performance/browser/viewer.html');
  await page.waitForFunction(() => '__viewerHarness' in window);
  const resultado = (await page.evaluate(() =>
    (
      window as unknown as { __viewerHarness: { run: () => Promise<ViewerPerfResultado> } }
    ).__viewerHarness.run(),
  )) as ViewerPerfResultado;
  const registro = {
    fecha: new Date().toISOString(),
    head: headActual(),
    entorno: { plataforma: process.platform, arch: process.arch },
    umbrales: UMBRALES,
    variantes:
      'harness: ruta real /flow/:id/dibujo exige auth+proyecto (RequireModule), no accesible sin login',
    resultados: resultado,
  };
  const referencia = guardarMedicion(testInfo, rutaBaseline, registro);

  expect(resultado.checksum, 'primer paint no vacío (píxeles pintados)').not.toBe(0);
  expect(resultado.cargaMs, 'carga getDocument (ms)').toBeLessThan(UMBRALES.cargaMs);
  expect(resultado.primerPaintMs, 'primer paint a canvas (ms)').toBeLessThan(
    UMBRALES.primerPaintMs,
  );
  expect(resultado.zoomPan.fps, 'FPS zoom/pan sintético').toBeGreaterThanOrEqual(
    UMBRALES.zoomPanFpsMin,
  );
  if (resultado.memoriaUsadaMiB !== undefined) {
    expect(resultado.memoriaUsadaMiB, 'heap JS (MiB, informativo)').toBeLessThan(
      UMBRALES.heapMaxMiB,
    );
  }

  const base = referencia();
  if (base === undefined) return;
  expect(resultado.cargaMs, 'no-regresión: carga').toBeLessThanOrEqual(
    base.cargaMs * TOLERANCIA.tiempoFactor,
  );
  expect(resultado.primerPaintMs, 'no-regresión: primer paint').toBeLessThanOrEqual(
    base.primerPaintMs * TOLERANCIA.tiempoFactor,
  );
  expect(resultado.zoomPan.fps, 'no-regresión: FPS zoom/pan').toBeGreaterThanOrEqual(
    base.zoomPan.fps * TOLERANCIA.fpsFactor,
  );
});
