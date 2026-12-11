import { describe, expect, it } from 'vitest';
import { anclarPuntaDeTee } from '../junctionAutoSplit.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

// M-03 (auditoría 2026-12-11): etapa de cálculo del ancla de tee extraída y probada
// directa, sin correr el split completo. Contrato: proyecta el punto sobre el tronco y
// solo apoya la punta corrida (>0,5 px) que estaba a ≤ tolSnap del punto clasificado.

const tronco = (pts: number[][]): PlanoRamal =>
  ({ id: 'TR', net: 'rci', tipo: 'ramal', padre: null, pts, label: 'TR' }) as PlanoRamal;

const engine = (ramales: PlanoRamal[]): IPlanoEngineCore =>
  ({ ramales, zoom: 1 }) as unknown as IPlanoEngineCore;

const entrante = (pts: number[][]): PlanoRamal =>
  ({ id: 'IN', net: 'rci', tipo: 'ramal', padre: null, pts }) as PlanoRamal;

const tee = (punto: number[], vertice: number | null = null, segmento = 0) => ({
  tronco: { id: 'TR' },
  punto,
  vertice,
  segmento,
});

describe('anclarPuntaDeTee', () => {
  it('sin vértice: proyecta la punta corrida sobre el segmento del tronco', () => {
    const r = entrante([
      [50, 2],
      [50, 50],
    ]);
    const out = anclarPuntaDeTee(
      engine([
        tronco([
          [0, 0],
          [100, 0],
        ]),
      ]),
      r,
      tee([50, 2]),
    );
    expect(out).toEqual([[50, 0]]);
    expect(r.pts[0]).toEqual([50, 0]);
  });

  it('con vértice exacto: apoya la punta en ese vértice del tronco', () => {
    const r = entrante([
      [99, 1],
      [200, 0],
    ]);
    const out = anclarPuntaDeTee(
      engine([
        tronco([
          [0, 0],
          [100, 0],
          [200, 0],
        ]),
      ]),
      r,
      tee([99, 1], 1),
    );
    expect(out).toEqual([[100, 0]]);
    expect(r.pts[0]).toEqual([100, 0]);
  });

  it('punta ya a <0,5 px de la proyección: NO se mueve (doctrina ROCE)', () => {
    const r = entrante([
      [50, 0.3],
      [50, 50],
    ]);
    anclarPuntaDeTee(
      engine([
        tronco([
          [0, 0],
          [100, 0],
        ]),
      ]),
      r,
      tee([50, 0.3]),
    );
    expect(r.pts[0]).toEqual([50, 0.3]);
  });

  it('punta lejos del punto clasificado (> tolSnap): NO se mueve', () => {
    const r = entrante([
      [80, 2],
      [80, 50],
    ]);
    anclarPuntaDeTee(
      engine([
        tronco([
          [0, 0],
          [100, 0],
        ]),
      ]),
      r,
      tee([50, 2]),
    );
    expect(r.pts[0]).toEqual([80, 2]);
  });

  it('segmento degenerado: sin proyección, se usa el punto clasificado', () => {
    const r = entrante([
      [0, 2],
      [0, 50],
    ]);
    const out = anclarPuntaDeTee(
      engine([
        tronco([
          [0, 0],
          [0, 0],
        ]),
      ]),
      r,
      tee([0, 2]),
    );
    expect(out).toEqual([[0, 2]]);
    expect(r.pts[0]).toEqual([0, 2]);
  });
});
