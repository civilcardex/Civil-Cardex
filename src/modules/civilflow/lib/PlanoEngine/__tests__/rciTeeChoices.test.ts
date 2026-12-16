import { engineCruzVariosTroncos, terminarTrazo } from './rciTeeFixtures.ts';
import { describe, it, expect, vi } from 'vitest';
import { markDirty } from '../dirtyPipeline.ts';

// Casos que SÍ muestran decisión/diálogo: la unión ambigua de verdad (varios troncos)
// y el resaltado mientras la decisión está pendiente. La decisión solo aparece al
// terminar el trazo (terminarTrazo → finishRamal); los casos automáticos y el cruce
// visual sin unión viven en rciTeeAmbigua.test.ts.

describe('unión ambigua de verdad (varios troncos): UNA decisión al terminar el trazo', () => {
  it('pide UNA decisión: 0 parte el tronco elegido; -1 deja los trazos sin unir', () => {
    const { engine, decisiones } = engineCruzVariosTroncos();
    terminarTrazo(engine, [
      [0, 0],
      [220, 0],
    ]);
    expect(decisiones).toHaveLength(1);
    expect(decisiones[0].punto).toEqual([100, 0]);
    expect(decisiones[0].opciones.length).toBeGreaterThanOrEqual(2);
    expect(engine._teeRciPendiente!.candidatos.length).toBeGreaterThanOrEqual(2);

    engine.resolverTeeRci(0);
    expect(engine._teeRciPendiente).toBeNull();
    expect(engine.ramales.filter((r) => r.mergesFrom)).toHaveLength(1);

    const { engine: eng2 } = engineCruzVariosTroncos();
    terminarTrazo(eng2, [
      [0, 0],
      [220, 0],
    ]);
    eng2.resolverTeeRci(-1);
    expect(eng2._teeRciPendiente).toBeNull();
    expect(eng2.ramales.filter((r) => r.mergesFrom)).toHaveLength(0);
  });
});

describe('resaltado de la unión pendiente (renderJunctions)', () => {
  it('dibuja el círculo de pendiente solo mientras haya decisión pendiente', async () => {
    const { renderJunctions } = await import('../renderers/renderJunctions.ts');
    const { engine } = engineCruzVariosTroncos();
    terminarTrazo(engine, [
      [0, 0],
      [220, 0],
    ]);
    Object.assign(engine, {
      zoom: 1,
      lineWidthScale: 1,
      mm2cvs: (mm: number) => mm,
      toCvs: (x: number, y: number) => ({ x, y }),
      getBajantesFantasma: () => [],
    });
    markDirty(engine);
    const arc = vi.fn();
    const ctx = {
      beginPath: vi.fn(),
      arc,
      save: vi.fn(),
      restore: vi.fn(),
      setLineDash: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    renderJunctions(ctx, engine);
    expect(arc).toHaveBeenCalledTimes(1); // el círculo discontinuo del punto resaltado
    engine.resolverTeeRci(-1);
    arc.mockClear();
    renderJunctions(ctx, engine);
    expect(arc).not.toHaveBeenCalled(); // resuelto → sin resaltado
  });
});
