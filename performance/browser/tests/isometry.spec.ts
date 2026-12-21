import { expect, test } from '@playwright/test';
import { guardarMedicion, headActual } from '../reference.ts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Rendimiento de ISOMETRÍA/CAD en Chromium (sin WebGL pesado): edificio sintético
 * grande 5 redes × 10 pisos × 100 ramales/piso (+1 bajante por celda) ≈ 10 500
 * elementos, construido con las funciones puras reales (isometryDataMaps, tramoTree,
 * geometry.project) + dibujo 2D canvas del iso. Umbrales SUAVES + no-regresión
 * contra performance/baselines/browser-isometry.json. Actualizar solo con PERF_UPDATE=1.
 */

interface IsometryPaso {
  elementos: number;
  medianaMs: number;
  reps: number;
  checksum: number;
}

interface IsometryCambiosPiso {
  tiemposMs: number[];
  medianaMs: number;
  reps: number;
  checksum: number;
}

interface IsometryPerfResultado {
  navegador: string;
  redes: number;
  pisos: number;
  elementos: number;
  mapas: IsometryPaso;
  arbol: IsometryPaso;
  dibujo: IsometryPaso;
  cambiosPiso: IsometryCambiosPiso;
  memoriaUsadaMiB?: number;
}

const aqui = path.dirname(fileURLToPath(import.meta.url));
const rutaBaseline = path.resolve(aqui, '../../baselines/browser-isometry.json');

// Umbrales SUAVES (orden de magnitud, holgados sobre la corrida real documentada en README).
const UMBRALES = {
  mapasMs: 2000,
  arbolMs: 2000,
  dibujoMs: 5000,
  cambioPisoMs: 2000,
  heapMaxMiB: 1024,
};
// No-regresión: cada paso ≤ 2× el baseline.
const TOLERANCIA = { tiempoFactor: 2 };

test('harness isometría/CAD (mapas, tramoTree, dibujo 2D con 10k elementos)', async ({
  page,
}, testInfo) => {
  await page.goto('/performance/browser/isometry.html');
  await page.waitForFunction(() => '__isometryHarness' in window);
  const resultado = (await page.evaluate(() =>
    (
      window as unknown as { __isometryHarness: { run: () => Promise<IsometryPerfResultado> } }
    ).__isometryHarness.run(),
  )) as IsometryPerfResultado;
  const registro = {
    fecha: new Date().toISOString(),
    head: headActual(),
    entorno: { plataforma: process.platform, arch: process.arch },
    umbrales: UMBRALES,
    resultados: resultado,
  };
  const referencia = guardarMedicion(testInfo, rutaBaseline, registro);

  expect(resultado.redes, 'redes sintéticas').toBe(5);
  expect(resultado.pisos, 'pisos sintéticos').toBe(10);
  expect(resultado.elementos, 'elementos totales (~10k)').toBeGreaterThanOrEqual(10_000);
  expect(resultado.mapas.medianaMs, 'buildIsometryDataMaps (ms)').toBeLessThan(UMBRALES.mapasMs);
  expect(resultado.arbol.medianaMs, 'buildTramoTree (ms)').toBeLessThan(UMBRALES.arbolMs);
  expect(resultado.dibujo.medianaMs, 'dibujo 2D iso 10k elementos (ms)').toBeLessThan(
    UMBRALES.dibujoMs,
  );
  expect(resultado.arbol.checksum, 'árbol agrupa todos los elementos').toBe(resultado.elementos);
  expect(resultado.dibujo.checksum, 'dibujo traza segmentos (no vacío)').toBeGreaterThan(0);
  expect(resultado.cambiosPiso.tiemposMs, '5 cambios de piso medidos').toHaveLength(5);
  expect(resultado.cambiosPiso.medianaMs, 'cambio de piso (mediana ms)').toBeLessThan(
    UMBRALES.cambioPisoMs,
  );
  expect(resultado.cambiosPiso.checksum, 'el piso activo agrupa sus elementos').toBe(
    resultado.elementos / resultado.pisos,
  );
  if (resultado.memoriaUsadaMiB !== undefined) {
    expect(resultado.memoriaUsadaMiB, 'heap JS (MiB, informativo)').toBeLessThan(
      UMBRALES.heapMaxMiB,
    );
  }

  const base = referencia();
  if (base === undefined) return;
  // Piso +1 ms: en pasos sub-ms manda la resolución del timer (0.5 → 1.3 ms era ruido, no regresión).
  const limite = (base: number): number => Math.max(base * TOLERANCIA.tiempoFactor, base + 1);
  expect(resultado.mapas.medianaMs, 'no-regresión: mapas').toBeLessThanOrEqual(
    limite(base.mapas.medianaMs),
  );
  expect(resultado.arbol.medianaMs, 'no-regresión: tramoTree').toBeLessThanOrEqual(
    limite(base.arbol.medianaMs),
  );
  expect(resultado.dibujo.medianaMs, 'no-regresión: dibujo').toBeLessThanOrEqual(
    limite(base.dibujo.medianaMs),
  );
});

// El harness acepta opciones de tamaño: 5 redes × 10 pisos × 499 ramales + 50 bajantes
// = 25 000 elementos exactos. Sin baseline propio (solo umbrales suaves): el baseline
// versionado es el perfil de 10k del test anterior.
test('harness isometría/CAD perfil 25.000 elementos', async ({ page }) => {
  await page.goto('/performance/browser/isometry.html');
  await page.waitForFunction(() => '__isometryHarness' in window);
  const resultado = (await page.evaluate(() =>
    (
      window as unknown as {
        __isometryHarness: {
          run: (opciones?: { porPiso?: number }) => Promise<IsometryPerfResultado>;
        };
      }
    ).__isometryHarness.run({ porPiso: 499 }),
  )) as IsometryPerfResultado;

  expect(resultado.elementos, 'elementos totales (25k)').toBe(25_000);
  expect(resultado.mapas.medianaMs, 'buildIsometryDataMaps 25k (ms)').toBeLessThan(
    UMBRALES.mapasMs,
  );
  expect(resultado.arbol.medianaMs, 'buildTramoTree 25k (ms)').toBeLessThan(UMBRALES.arbolMs);
  expect(resultado.dibujo.medianaMs, 'dibujo 2D iso 25k (ms)').toBeLessThan(UMBRALES.dibujoMs);
  expect(resultado.cambiosPiso.medianaMs, 'cambio de piso 25k (mediana ms)').toBeLessThan(
    UMBRALES.cambioPisoMs,
  );
  expect(resultado.arbol.checksum, 'árbol agrupa los 25k').toBe(resultado.elementos);
  expect(resultado.dibujo.checksum, 'dibujo traza segmentos').toBeGreaterThan(0);
  // eslint-disable-next-line no-console -- salida de la medición
  console.log(
    `[isometry-25k] ${resultado.elementos} elementos · mapas ${resultado.mapas.medianaMs} ms · árbol ${resultado.arbol.medianaMs} ms · dibujo ${resultado.dibujo.medianaMs} ms · cambio piso ${resultado.cambiosPiso.medianaMs} ms · heap ${resultado.memoriaUsadaMiB ?? 'n/d'} MiB`,
  );
});
