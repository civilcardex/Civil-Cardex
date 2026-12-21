import { expect, test } from '@playwright/test';
import { guardarMedicion, headActual } from '../reference.ts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Rendimiento hidráulico en Chromium: abre hydraulic.html (Vite local, E2E), mide cálculo de
 * 1000 tramos, long tasks, FPS dibujando 5 s y memoria JS; compara contra
 * performance/baselines/browser.json si existe. Actualizar solo con PERF_UPDATE=1. Ej: FPS >= 30, long task máx < 200 ms, 1000 tramos < 2 s.
 */

interface PerfResultado {
  navegador: string;
  calculo: {
    nombre: string;
    tramos: number;
    reps: number;
    minMs: number;
    maxMs: number;
    medianaMs: number;
    checksum: number;
  };
  fps: { frames: number; segundos: number; fps: number };
  longTasks: { soportado: boolean; count: number; maxMs: number; totalMs: number };
  memoria: { soportada: boolean; usadaMiB?: number; totalMiB?: number; limiteMiB?: number };
  trabajoPesadoMs?: number;
}

const aqui = path.dirname(fileURLToPath(import.meta.url));
const rutaBaseline = path.resolve(aqui, '../../baselines/browser.json');

// Tolerancias de no-regresión: el ruido de una máquina compartida no debe pintar el test de rojo.
const TOLERANCIA = { calculoFactor: 1.5, fpsFactor: 0.7, longTaskFactor: 3, longTaskExtraMs: 250 };

test('harness hidráulico en el navegador (cálculo, long tasks, FPS, memoria)', async ({
  page,
}, testInfo) => {
  await page.goto('/performance/browser/hydraulic.html');
  await page.waitForFunction(() => '__perfHarness' in window);
  const resultado = (await page.evaluate(() =>
    (
      window as unknown as { __perfHarness: { run: () => Promise<PerfResultado> } }
    ).__perfHarness.run(),
  )) as PerfResultado;
  const registro = {
    fecha: new Date().toISOString(),
    head: headActual(),
    entorno: { plataforma: process.platform, arch: process.arch },
    resultados: resultado,
  };
  const referencia = guardarMedicion(testInfo, rutaBaseline, registro);

  // Umbrales SUAVES a propósito: miden orden de magnitud, no una máquina exacta.
  expect(resultado.calculo.medianaMs, 'cálculo de 1000 tramos (ms)').toBeLessThan(2000);
  expect(resultado.longTasks.soportado, 'Long Tasks API soportada en Chromium').toBe(true);
  expect(resultado.longTasks.maxMs, 'long task máxima (ms)').toBeLessThan(200);
  expect(resultado.fps.fps, 'FPS dibujando 5 s').toBeGreaterThanOrEqual(30);
  if (resultado.memoria.soportada) {
    expect(resultado.memoria.usadaMiB, 'heap JS usado (MiB)').toBeLessThan(1024);
  }

  const base = referencia();
  if (base === undefined) return;
  expect(resultado.calculo.medianaMs, 'no-regresión: cálculo').toBeLessThanOrEqual(
    // Piso de 1 ms: a escala sub-ms manda la resolución del timer (0,2 → 0,4 ms era ruido,
    // no una regresión real).
    Math.max(base.calculo.medianaMs * TOLERANCIA.calculoFactor, base.calculo.medianaMs + 1),
  );
  expect(resultado.fps.fps, 'no-regresión: FPS').toBeGreaterThanOrEqual(
    base.fps.fps * TOLERANCIA.fpsFactor,
  );
  expect(resultado.longTasks.maxMs, 'no-regresión: long task máxima').toBeLessThanOrEqual(
    // Margen amplio: una long task es un único evento y sufre JIT/GC/carga de la máquina
    // (81 ms base → 199 ms en una corrida). ×3 (o +250 ms) sigue atrapando un bloqueo real.
    Math.max(
      base.longTasks.maxMs * TOLERANCIA.longTaskFactor,
      base.longTasks.maxMs + TOLERANCIA.longTaskExtraMs,
    ),
  );
});
