import { describe, it, expect, vi } from 'vitest';
import { drawRamalPath } from '../renderers/drawRamalPath.ts';
import type { IPlanoEngineCore, PlanoRamal, PlanoBajante } from '../PlanoState.ts';
import { ramalConDefaults } from './ramalFixtures.ts';

/** El ramal entre el montante y el gabinete se corta en el borde de la caja (60×33 cm ensanchada
 *  ×1,2 hasta el borde visible de la caja del plano, ped. usuario 2026-12-31): ningún segmento
 *  dibujado cruza el interior, aunque el trazo la atraviese (ped. usuario 2026-12-30). Con
 *  realMmToCanvasPx identidad: semiancho 360, semialto 198. */

function makeEngine(ramales: PlanoRamal[], bajantes: PlanoBajante[]): IPlanoEngineCore {
  const engine: Partial<IPlanoEngineCore> = {
    ramales,
    bajantes,
    dims: [],
    textAnnots: [],
    areas: [],
    crossFloorGhosts: [],
    guideLines: [],
    selId: null,
    selectedGhostId: null,
    _isGhostSel: false,
    _hiddenNets: new Set(),
    activeNet: 'rci',
    tipoTramo: 'ramal',
    padreTributario: null,
    tool: 'line',
    activeRamal: null,
    _ramalDefaults: { material: '', diametro: '', pendiente: 0 },
    _netCounts: { rci: { ramal: 0, tributario: 0 } },
    nivelActual: { label: 'P1', n: 1, npt: 0 } as unknown as IPlanoEngineCore['nivelActual'],
    zoom: 1,
    toCvs: (x: number, y: number) => ({ x, y }),
    mm2cvs: (mm: number) => mm,
    realMmToCanvasPx: (mm: number) => mm,
    pxToM: (px: number) => px,
    cmToPlanePx: (cm: number) => cm,
    getBajantesFantasma: () => [],
    render: () => {},
    _emitSelect: () => {},
    _emitStatus: () => {},
    _markDirty: () => {},
    triggerAlert: () => {},
    _renumberRamales: () => {},
  };
  return engine as IPlanoEngineCore;
}

const gabinete = {
  id: 'GAB1',
  code: 'GAB1',
  net: 'rci',
  tipo: 'gabinete',
  x: 0,
  y: 0,
} as unknown as PlanoBajante;

describe('gabinete trim: el ramal se corta en el borde de la caja', () => {
  it('ramal que atraviesa el gabinete: se dibuja fuera, con corte en ambos bordes', () => {
    const moveTo = vi.fn();
    const lineTo = vi.fn();
    const noop = () => {};
    const ctx = {
      beginPath: noop,
      closePath: noop,
      moveTo,
      lineTo,
      stroke: noop,
      arc: noop,
      fill: noop,
      fillRect: noop,
      save: noop,
      restore: noop,
      setLineDash: noop,
      lineWidth: 0,
      strokeStyle: '',
      globalAlpha: 1,
    } as unknown as CanvasRenderingContext2D;
    const r = ramalConDefaults({
      id: 'RRCI6',
      label: 'RRCI6',
      net: 'rci',
      tipo: 'ramal',
      diametro: '6"',
    })({
      pts: [
        [-400, 0],
        [400, 0],
      ],
      ini: '',
      fin: '',
    });
    const engine = makeEngine([r], [gabinete]);
    drawRamalPath(ctx, r.pts, engine, '#0f0');
    const moves = moveTo.mock.calls as Array<[number, number]>;
    const lines = lineTo.mock.calls as Array<[number, number]>;
    /* Entra por un borde (−360) y reaparece por el otro (+360): nada se dibuja dentro. */
    expect(lines).toContainEqual([-360, 0]);
    expect(moves).toContainEqual([360, 0]);
    for (const [x] of [...moves, ...lines]) {
      expect(Math.abs(x)).toBeGreaterThanOrEqual(360 - 1e-9);
    }
    /* La geometría guardada no se toca (solo se recorta el dibujo). */
    expect(r.pts).toEqual([
      [-400, 0],
      [400, 0],
    ]);
  });

  it('ramal multipunto que cruza la caja (como RRCI6-P1): ningún segmento dibujado dentro del rectángulo', () => {
    const moveTo = vi.fn();
    const lineTo = vi.fn();
    const noop = () => {};
    const ctx = {
      beginPath: noop,
      closePath: noop,
      moveTo,
      lineTo,
      stroke: noop,
      arc: noop,
      fill: noop,
      fillRect: noop,
      save: noop,
      restore: noop,
      setLineDash: noop,
      lineWidth: 0,
      strokeStyle: '',
      globalAlpha: 1,
    } as unknown as CanvasRenderingContext2D;
    const r = ramalConDefaults({
      id: 'RRCI6',
      label: 'RRCI6',
      net: 'rci',
      tipo: 'ramal',
      diametro: '6"',
    })({
      /* Desde el montante (derecha) cruza la caja, bordea por la izquierda y baja. */
      pts: [
        [400, 0],
        [0, 0],
        [-350, 60],
        [-350, 220],
        [-50, 220],
      ],
      ini: '',
      fin: '',
    });
    const engine = makeEngine([r], [gabinete]);
    drawRamalPath(ctx, r.pts, engine, '#0f0');
    const moves = moveTo.mock.calls as Array<[number, number]>;
    const lines = lineTo.mock.calls as Array<[number, number]>;
    /* Ningún punto dibujado en el INTERIOR estricto del rectángulo (bordes sí). */
    for (const [x, y] of [...moves, ...lines]) {
      const dentro = Math.abs(x) < 360 - 1e-9 && Math.abs(y) < 198 - 1e-9;
      expect(dentro, `punto dentro del gabinete (${x},${y})`).toBe(false);
    }
    /* El tramo montante→gabinete sí se dibuja hasta el borde derecho (+360). */
    expect(lines).toContainEqual([360, 0]);
  });
});
