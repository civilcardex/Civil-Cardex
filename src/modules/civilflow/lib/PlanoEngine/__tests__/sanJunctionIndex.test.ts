import { describe, it, expect } from 'vitest';
import { crearCtxSanJunction } from '../sanJunctionGeometry.ts';
import { detectarJunctiones } from '../sanJunctionDetect.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

/**
 * Índice local de sanJunctionDetect: la detección debe seguir viendo lo mismo que el barrido
 * completo (vértices y CUERPOS que pasan por el punto) aunque ahora consulte por celda.
 * Ej: una T donde el tronco pasa de largo sin vértice en la unión.
 */

function makeEngine(ramales: PlanoRamal[]): IPlanoEngineCore {
  const engine: Partial<IPlanoEngineCore> = {
    ramales,
    bajantes: [],
    textAnnots: [],
    areas: [],
    guideLines: [],
    selId: null,
    activeNet: 'san',
    zoom: 1,
    _loadedPlanId: 1,
    _hiddenNets: new Set(),
    _netCounts: {
      san: { ramal: 1, tributario: 0 },
      ll: { ramal: 0, tributario: 0 },
      af: { ramal: 0, tributario: 0 },
      ac: { ramal: 0, tributario: 0 },
      gas: { ramal: 0, tributario: 0 },
      vent: { ramal: 0, tributario: 0 },
      rci: { ramal: 0, tributario: 0 },
    },
    toPlane: (x, y) => ({ x, y }),
    toCvs: (x, y) => ({ x, y }),
    pxToM: (px: number) => px,
    render: () => {},
    _markDirty: () => {},
    _emitSelect: () => {},
    _emitStatus: () => {},
    _emitDelete: () => {},
    _renumberRamales: () => {},
    _renumberBajantes: () => {},
    _renumberMontantes: () => {},
    _renumberAreas: () => {},
  };
  return engine as IPlanoEngineCore;
}

const ramal = (o: object) => ({ id: 'RS1', net: 'san', tipo: 'ramal', ...o }) as never;

describe('detectarJunctiones con índice por celda', () => {
  it('tee con tronco que PASA por el punto (sin vértice): el cuerpo entra en la unión', () => {
    const eng = makeEngine([
      // Tronco largo: su cuerpo cruza (5,0), no tiene vértice ahí.
      ramal({
        pts: [
          [-10, 0],
          [20, 0],
        ],
      }),
      ramal({
        id: 'RS2',
        pts: [
          [5, -5],
          [5, 0],
        ],
      }),
      ramal({
        id: 'RS3',
        pts: [
          [5, 0],
          [5, 10],
        ],
      }),
    ]);
    const ctx = crearCtxSanJunction(
      eng,
      eng.ramales.filter((r) => r.net === 'san'),
    );
    const res = detectarJunctiones(eng, ctx);
    // El primer ramal que toca el punto (por cuerpo) es el tronco RS1.
    expect(res.teeRamalIds).toContain('RS1');
    expect(res.junctionPositions.length).toBe(0);
  });

  it('yee doble persistida: el escape de bandera muerta sigue funcionando con el índice', () => {
    // Yee convertida en tee: par persistido en (10,0) y geometría de tee genuina. El punto par
    // ya no es unión viva (ningún ramal lo toca) → la bandera debe limpiarse.
    const conBandera = ramal({
      pts: [
        [0, 0],
        [10, 0],
      ],
      yeeDobleAt: [
        [10, 0],
        [20, 20],
      ],
    });
    const eng = makeEngine([
      conBandera,
      ramal({
        id: 'RS2',
        pts: [
          [10, -5],
          [10, 0],
        ],
      }),
      ramal({
        id: 'RS3',
        pts: [
          [10, 0],
          [10, 10],
        ],
      }),
      ramal({
        id: 'RS4',
        pts: [
          [10, 0],
          [30, 0],
        ],
      }),
    ]);
    const ctx = crearCtxSanJunction(
      eng,
      eng.ramales.filter((r) => r.net === 'san'),
    );
    detectarJunctiones(eng, ctx);
    expect((conBandera as unknown as { yeeDobleAt?: number[][] }).yeeDobleAt).toBeUndefined();
  });
});
