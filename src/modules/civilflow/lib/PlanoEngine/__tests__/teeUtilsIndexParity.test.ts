import { describe, it, expect } from 'vitest';
import { pickTeeBranchDir } from '../renderers/teeUtils.ts';
import { pointToSegmentDist } from '../HitTester.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

/**
 * PARIDAD de `pickTeeBranchDir`: ahora los candidatos salen del índice del frame (vértice en el
 * punto o cuerpo que pasa por él) en vez de barrer todos los ramales. Estas pruebas comparan
 * contra la implementación ingenua original sobre un fixture grande: mismo lado elegido.
 */

const ramal = (id: string, net: string, pts: number[][]): PlanoRamal =>
  ({ id, net, tipo: 'ramal', padre: null, pts }) as unknown as PlanoRamal;

function engineCon(ramales: PlanoRamal[]): IPlanoEngineCore {
  return { ramales, bajantes: [] } as unknown as IPlanoEngineCore;
}

/** Copia literal del algoritmo ingenuo que tenía teeUtils antes del índice. */
function pickIngenuo(
  engine: IPlanoEngineCore,
  ownId: string,
  net: string,
  pt: number[],
  throughDx: number,
  throughDy: number,
  fallbackPx: number,
  fallbackPy: number,
): { px: number; py: number } {
  const px = fallbackPx;
  const py = fallbackPy;
  const pxAlt = -fallbackPx;
  const pyAlt = -fallbackPy;
  const CROSS_TOL = 0.5;
  let crossDir: { x: number; y: number } | null = null;
  let bestPerp = 2;
  for (const cr of engine.ramales) {
    if (cr.net !== net || cr.id === ownId) continue;
    if (!cr.pts || cr.pts.length < 2) continue;
    for (let ci = 0; ci < cr.pts.length - 1; ci++) {
      if (
        pointToSegmentDist(
          pt[0],
          pt[1],
          cr.pts[ci][0],
          cr.pts[ci][1],
          cr.pts[ci + 1][0],
          cr.pts[ci + 1][1],
        ) < CROSS_TOL
      ) {
        const dToCi = Math.hypot(cr.pts[ci][0] - pt[0], cr.pts[ci][1] - pt[1]);
        const dToCiNext = Math.hypot(cr.pts[ci + 1][0] - pt[0], cr.pts[ci + 1][1] - pt[1]);
        const farPt = dToCi >= dToCiNext ? cr.pts[ci] : cr.pts[ci + 1];
        const cdx = farPt[0] - pt[0];
        const cdy = farPt[1] - pt[1];
        const clen = Math.hypot(cdx, cdy);
        if (clen <= 0.01) continue;
        const ux = cdx / clen;
        const uy = cdy / clen;
        const d = Math.abs(ux * throughDx + uy * throughDy);
        if (d < bestPerp) {
          bestPerp = d;
          crossDir = { x: ux, y: uy };
        }
      }
    }
  }
  if (crossDir) {
    const dotP = px * crossDir.x + py * crossDir.y;
    const dotA = pxAlt * crossDir.x + pyAlt * crossDir.y;
    if (dotA > dotP) return { px: pxAlt, py: pyAlt };
    return { px, py };
  }
  const PERP_EPS = 0.1;
  if (py > PERP_EPS) return { px: -px, py: -py };
  if (Math.abs(py) <= PERP_EPS && px < 0) return { px: -px, py: -py };
  return { px, py };
}

/** Fixture determinista: rejilla de ramales horizontales/verticales con cruces en los nudos. */
function fixture(): PlanoRamal[] {
  const out: PlanoRamal[] = [];
  const nets = ['af', 'san', 'vent'];
  for (let i = 0; i < 40; i++) {
    out.push(
      ramal(`H${i}`, nets[i % 3], [
        [0, i * 37],
        [600, i * 37],
      ]),
    );
    out.push(
      ramal(`V${i}`, nets[(i + 1) % 3], [
        [i * 23, 0],
        [i * 23, 500],
      ]),
    );
  }
  for (let i = 0; i < 40; i++) {
    out.push(
      ramal(`D${i}`, nets[(i + 2) % 3], [
        [i * 11, 0],
        [i * 11 + 90, 90],
      ]),
    );
  }
  return out;
}

describe('pickTeeBranchDir · paridad con el barrido ingenuo', () => {
  it('elige el mismo lado para cada vértice del fixture', () => {
    const eng = engineCon(fixture());
    let comparados = 0;
    for (const r of eng.ramales.slice(0, 30)) {
      for (let i = 0; i < r.pts.length; i++) {
        const pt = r.pts[i];
        const prev = r.pts[Math.max(0, i - 1)];
        const next = r.pts[Math.min(r.pts.length - 1, i + 1)];
        const dx = next[0] - prev[0];
        const dy = next[1] - prev[1];
        const len = Math.hypot(dx, dy) || 1;
        const throughDx = dx / len;
        const throughDy = dy / len;
        const optimo = pickTeeBranchDir(eng, r.id, r.net, pt, throughDx, throughDy, 0, 1);
        const ingenuo = pickIngenuo(eng, r.id, r.net, pt, throughDx, throughDy, 0, 1);
        expect(optimo).toEqual(ingenuo);
        comparados++;
      }
    }
    expect(comparados).toBeGreaterThanOrEqual(60);
  });

  it('ignora ramales de otra red y al propio ramal', () => {
    const eng = engineCon([
      ramal('THROUGH', 'af', [
        [0, 0],
        [20, 0],
      ]),
      ramal('OTHER_NET', 'san', [
        [20, 0],
        [20, 30],
      ]),
    ]);
    expect(pickTeeBranchDir(eng, 'THROUGH', 'af', [20, 0], 1, 0, 0, 1)).toEqual(
      pickIngenuo(eng, 'THROUGH', 'af', [20, 0], 1, 0, 0, 1),
    );
  });
});
