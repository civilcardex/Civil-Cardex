import { expect, test } from '@playwright/test';
import { guardarMedicion, headActual } from '../reference.ts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Rendimiento WebGL/isometría en Chromium: abre webgl.html (Vite local, E2E; three.js) y
 * mide con 500/2000/5000/10000 cubos instanciados FPS girando 3 s, draw calls, memoria de
 * GPU (renderer.info), construcción y dispose, 5 ciclos abrir/cerrar y pérdida/restauración
 * de contexto (WEBGL_lose_context). Umbrales SUAVES + no-regresión contra
 * performance/baselines/browser-webgl.json. Actualizar solo con PERF_UPDATE=1.
 */

interface WebglCaso {
  cubos: number;
  construccionMs: number;
  frames: number;
  segundos: number;
  fps: number;
  drawCalls: number;
  triangulos: number;
  geometrias: number;
  texturas: number;
  disposeMs: number;
  geometriasTrasDispose: number;
  texturasTrasDispose: number;
}

interface WebglCiclo {
  ciclo: number;
  geometriasAntesDispose: number;
  geometriasTrasDispose: number;
  texturasTrasDispose: number;
}

interface WebglContexto {
  extensionDisponible: boolean;
  perdido: boolean;
  restaurado: boolean;
  restauracionMs: number;
  primerFrameMs: number;
  pixelesNoNegros: number;
  geometriasTrasRestaurar: number;
}

interface WebglPerfResultado {
  navegador: string;
  glInfo: string;
  memoriaBase: { geometrias: number; texturas: number };
  casos: WebglCaso[];
  ciclos: WebglCiclo[];
  contexto: WebglContexto;
}

const aqui = path.dirname(fileURLToPath(import.meta.url));
const rutaBaseline = path.resolve(aqui, '../../baselines/browser-webgl.json');

// Umbrales SUAVES (orden de magnitud, no una máquina exacta). En headless Chromium WebGL
// corre sobre SwiftShader (software): FPS bajo es esperable y se documenta en README.
const UMBRALES = {
  // FPS mínimo por cantidad de cubos: en headless Chromium WebGL corre sobre SwiftShader
  // (software), así que el umbral es de orden de magnitud y depende de N (medido: 47/14/6.2/3.1).
  fpsMin: { 500: 20, 2000: 6, 5000: 2, 10000: 1 } as Record<number, number>,
  construccionMaxMs: 3000,
  disposeMaxMs: 1000,
  restauracionMaxMs: 5000,
  primerFrameMaxMs: 2000,
  drawCallsMax: 3,
  // Tolerancia del ciclo abrir/cerrar: renderer.info.memory puede quedar ±1 por recursos internos.
  memoriaTolerancia: 1,
};
// No-regresión contra el baseline: FPS no menos de 0.7×; construcción/dispose no más de 2×.
const TOLERANCIA = { fpsFactor: 0.7, tiempoFactor: 2 };

test('harness WebGL/isometría en el navegador (FPS, draw calls, memoria, contexto)', async ({
  page,
}, testInfo) => {
  await page.goto('/performance/browser/webgl.html');
  await page.waitForFunction(() => '__webglHarness' in window);
  const resultado = (await page.evaluate(() =>
    (
      window as unknown as { __webglHarness: { run: () => Promise<WebglPerfResultado> } }
    ).__webglHarness.run(),
  )) as WebglPerfResultado;
  const registro = {
    fecha: new Date().toISOString(),
    head: headActual(),
    entorno: { plataforma: process.platform, arch: process.arch },
    umbrales: UMBRALES,
    resultados: resultado,
  };
  const referencia = guardarMedicion(testInfo, rutaBaseline, registro);

  expect(resultado.casos.map((c) => c.cubos)).toEqual([500, 2000, 5000, 10000]);
  for (const caso of resultado.casos) {
    expect(caso.fps, `${caso.cubos} cubos: FPS`).toBeGreaterThanOrEqual(
      UMBRALES.fpsMin[caso.cubos],
    );
    expect(
      caso.drawCalls,
      `${caso.cubos} cubos: draw calls (InstancedMesh = 1)`,
    ).toBeLessThanOrEqual(UMBRALES.drawCallsMax);
    expect(caso.construccionMs, `${caso.cubos} cubos: construcción (ms)`).toBeLessThan(
      UMBRALES.construccionMaxMs,
    );
    expect(caso.disposeMs, `${caso.cubos} cubos: dispose (ms)`).toBeLessThan(UMBRALES.disposeMaxMs);
    expect(
      caso.geometriasTrasDispose,
      `${caso.cubos} cubos: geometrías tras dispose`,
    ).toBeLessThanOrEqual(resultado.memoriaBase.geometrias + UMBRALES.memoriaTolerancia);
  }

  // 5 ciclos: la memoria no crece monótonamente (cada ciclo cierra en el mismo valor).
  expect(resultado.ciclos).toHaveLength(5);
  const primero = resultado.ciclos[0].geometriasTrasDispose;
  for (const ciclo of resultado.ciclos) {
    expect(
      ciclo.geometriasTrasDispose,
      `ciclo ${ciclo.ciclo}: geometrías tras dispose`,
    ).toBeLessThanOrEqual(
      Math.max(primero, resultado.memoriaBase.geometrias) + UMBRALES.memoriaTolerancia,
    );
  }
  const crecimientoMonotono = resultado.ciclos.every(
    (c, i) => i === 0 || c.geometriasTrasDispose > resultado.ciclos[i - 1].geometriasTrasDispose,
  );
  expect(crecimientoMonotono, 'geometrías crecen en cada ciclo (fuga)').toBe(false);

  // Pérdida/restauración de contexto: three debe detectar y restaurar; el frame vuelve a pintar.
  const ctx = resultado.contexto;
  expect(ctx.extensionDisponible, 'WEBGL_lose_context disponible').toBe(true);
  expect(ctx.perdido, 'evento webglcontextlost detectado').toBe(true);
  expect(ctx.restaurado, 'evento webglcontextrestored detectado').toBe(true);
  expect(ctx.restauracionMs, 'restauración (ms)').toBeLessThan(UMBRALES.restauracionMaxMs);
  expect(ctx.primerFrameMs, 'primer frame tras restaurar (ms)').toBeLessThan(
    UMBRALES.primerFrameMaxMs,
  );
  expect(ctx.pixelesNoNegros, 'píxeles dibujados tras restaurar').toBeGreaterThan(0);

  const base = referencia();
  if (base === undefined) return;
  for (const caso of resultado.casos) {
    const casoBase = base.casos.find((c) => c.cubos === caso.cubos);
    if (!casoBase) throw new Error(`Falta la referencia de ${caso.cubos} cubos`);
    expect(caso.fps, `no-regresión: FPS ${caso.cubos} cubos`).toBeGreaterThanOrEqual(
      casoBase.fps * TOLERANCIA.fpsFactor,
    );
    expect(
      caso.construccionMs,
      `no-regresión: construcción ${caso.cubos} cubos`,
    ).toBeLessThanOrEqual(
      // Piso de +20 ms: la construcción es de unos pocos ms y el ruido de máquina
      // compartida (JIT/GC/SwiftShader) supera el ×2 de sobra (4,6->16 ms sin regresión real).
      Math.max(casoBase.construccionMs * TOLERANCIA.tiempoFactor, casoBase.construccionMs + 20),
    );
  }
});
