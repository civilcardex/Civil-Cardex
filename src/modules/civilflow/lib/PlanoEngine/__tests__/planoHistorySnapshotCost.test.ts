import { describe, expect, it } from 'vitest';
import { PlanoHistory } from '../PlanoHistory.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

// Costo del registro de historial (plan 2026-12-02, ronda 2). Los caminos de edición
// marcan dirty DOS veces por acción: la segunda marca es un duplicado que ya no clona.
// Los umbrales son LOCALES (mismo equipo que la línea base); las cifras de la auditoría
// son la referencia, no la meta de esta máquina.

function coreCon(cantidad: number): IPlanoEngineCore {
  const ramales: PlanoRamal[] = Array.from(
    { length: cantidad },
    (_, i) =>
      ({
        id: `R${i}`,
        net: 'san',
        pts: [
          [i, 0],
          [i + 10, 0],
          [i + 10, 10],
          [i + 20, 10],
        ],
        diametro: i % 2 ? '2"' : '4"',
        aparatoFin: i % 3 ? 'lav' : '',
      }) as unknown as PlanoRamal,
  );
  const core = {
    ramales,
    bajantes: [],
    areas: [],
    dims: [],
    textAnnots: [],
    guideLines: [],
    crossFloorGhosts: [],
    _netCounts: {},
    activeRamal: null,
    activeArea: null,
    selId: null,
    render: () => {},
    _emitSelect: () => {},
    _onDirtyCb: null,
  };
  return core as unknown as IPlanoEngineCore;
}

function medir(fn: () => void, muestras = 200) {
  const tiempos: number[] = [];
  for (let i = 0; i < muestras; i++) {
    const t0 = performance.now();
    fn();
    tiempos.push(performance.now() - t0);
  }
  tiempos.sort((a, b) => a - b);
  return {
    mediana: tiempos[Math.floor(muestras / 2)],
    p95: tiempos[Math.floor(muestras * 0.95) - 1],
  };
}

// Benchmark, no gate: bajo la suite completa en paralelo los tiempos se contaminan. Se corre
// a propósito con BENCH=1 (mismo equipo, sin carga) y las cifras van al documento de progreso.
const BENCH = process.env.BENCH === '1';
// Límite alto: 200 muestras a 5.000 ramales pasa de los 5 s por defecto.
const benchmark = (nombre: string, fn: () => void) => (BENCH ? it : it.skip)(nombre, fn, 120000);

describe('costo del registro de historial por tamaño de dibujo', () => {
  for (const cantidad of [500, 2000, 5000]) {
    benchmark(`${cantidad} ramales: la marca duplicada no paga el clonado de la pila`, () => {
      const core = coreCon(cantidad);
      const hist = new PlanoHistory(core);
      hist.saveSnapshot(); // S0

      // 50 marcas duplicadas (el segundo mark de cada acción de edición).
      const dup = medir(() => hist.saveSnapshot());
      // Referencia del mismo proceso: cuánto cuesta SOLO clonar la colección más pesada.
      const clonPuro = medir(() => structuredClone(core.ramales));
      console.log(
        `[ronda 2] ${cantidad} ramales — duplicado: mediana ${dup.mediana.toFixed(2)} ms / p95 ${dup.p95.toFixed(2)} ms; ` +
          `solo clonar ramales: p95 ${clonPuro.p95.toFixed(2)} ms`,
      );
      // Si el duplicado volviera a clonar, su costo arrancaría en el del clon completo
      // (7 colecciones, no una). Quedarse por debajo del clon de UNA es la prueba de que
      // descarta antes de congelar; el test de cero clones fija el caso exacto.
      expect(dup.mediana).toBeLessThan(clonPuro.mediana);
    });

    benchmark(`${cantidad} ramales: heap retenido tras 50 capturas reales`, () => {
      const core = coreCon(cantidad);
      const hist = new PlanoHistory(core);
      hist.saveSnapshot();
      // Muestras REALES: cada una cambia algo para que NO se dedupe — medir el duplicado
      // mediría el caso barato, no lo que retiene la pila.
      for (let i = 0; i < 50; i++) {
        core.ramales[0].diametro = `P${i}`;
        core.ramales[cantidad - 1].pts[0][0] = i;
        hist.saveSnapshot();
      }
      const mib = process.memoryUsage().heapUsed / (1024 * 1024);
      console.log(`[ronda 0] ${cantidad} ramales — heap tras 50 capturas: ${mib.toFixed(1)} MiB`);
      expect(mib).toBeGreaterThan(0);
    });
  }
});
