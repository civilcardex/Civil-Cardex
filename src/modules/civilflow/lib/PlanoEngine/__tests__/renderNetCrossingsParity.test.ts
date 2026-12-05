import { describe, it, expect } from 'vitest';
import { crucesEntreRedes, renderNetCrossings } from '../renderers/renderNetCrossings.ts';
import { invalidarIndiceGeometria } from '../renderers/frameIndex.ts';
import type { IPlanoEngineCore, PlanoBajante, PlanoRamal } from '../PlanoState.ts';

/**
 * PARIDAD del pase de cruces entre redes: la versión por celdas sólo puede comparar pares de
 * segmentos que comparten celda (un cruce real siempre cae en una celda que ambos visitan).
 * Estas pruebas exigen EXACTAMENTE los mismos cruces, en el mismo orden, que el doble barrido
 * ingenuo sobre un fixture grande y determinista.
 */

const NETS_FIXTURE = ['af', 'ac', 'san', 'll', 'gas', 'rci', 'vent'];

function engineCon(ramales: PlanoRamal[], bajantes: PlanoBajante[] = []): IPlanoEngineCore {
  return {
    ramales,
    bajantes,
    crossFloorGhosts: [],
    _hiddenNets: new Set<string>(),
    nivelActual: { label: 'P1', n: 1, npt: 0 },
  } as unknown as IPlanoEngineCore;
}

const ramal = (id: string, net: string, pts: number[][], tipo = 'ramal'): PlanoRamal =>
  ({ id, net, tipo, padre: null, pts }) as unknown as PlanoRamal;

/** Generador determinista (LCG) para que el fixture sea grande pero reproducible. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function fixtureRamales(n = 320, seed = 12345): PlanoRamal[] {
  const rnd = lcg(seed);
  const out: PlanoRamal[] = [];
  for (let i = 0; i < n; i++) {
    let cx = rnd() * 2000;
    let cy = rnd() * 2000;
    const pts: number[][] = [[cx, cy]];
    const segs = 1 + Math.floor(rnd() * 3);
    for (let s = 0; s < segs; s++) {
      const ang = rnd() * Math.PI * 2;
      const len = 30 + rnd() * 170;
      cx += Math.cos(ang) * len;
      cy += Math.sin(ang) * len;
      pts.push([cx, cy]);
    }
    out.push(
      ramal(
        `R${i}`,
        NETS_FIXTURE[i % NETS_FIXTURE.length],
        pts,
        i % 5 === 0 ? 'tributario' : 'ramal',
      ),
    );
  }
  return out;
}

interface HitNaive {
  x: number;
  y: number;
  ra: PlanoRamal;
  rb: PlanoRamal;
  a: number;
  b: number;
}

/** Copia del barrido ORIGINAL (todos los pares de ramales y sus segmentos), como referencia. */
function crucesIngenuos(engine: IPlanoEngineCore): HitNaive[] {
  const ramales = engine.ramales.filter(
    (r) =>
      (r.tipo === 'ramal' || r.tipo === 'tributario') &&
      r.pts &&
      r.pts.length >= 2 &&
      !engine._hiddenNets.has(r.net),
  );
  const seen = new Set<string>();
  const bajantePts: [number, number][] = [];
  for (const b of engine.bajantes) {
    if (engine._hiddenNets.has(b.net)) continue;
    const lvl = engine.nivelActual?.label ?? '';
    const disp = b.desplazamientos?.[lvl];
    bajantePts.push([b.x + (disp?.dx || 0), b.y + (disp?.dy || 0)]);
  }
  for (const g of engine.crossFloorGhosts) {
    if (engine._hiddenNets.has(g.net)) continue;
    bajantePts.push([g.x, g.y]);
  }
  const nearBajante = (x: number, y: number) =>
    bajantePts.some(([bx, by]) => Math.hypot(bx - x, by - y) < 10);
  const out: HitNaive[] = [];
  for (let i = 0; i < ramales.length; i++) {
    const ra = ramales[i];
    for (let j = i + 1; j < ramales.length; j++) {
      const rb = ramales[j];
      if (ra.net === rb.net) continue;
      for (let a = 0; a < ra.pts.length - 1; a++) {
        for (let b = 0; b < rb.pts.length - 1; b++) {
          const ax = ra.pts[a][0],
            ay = ra.pts[a][1],
            bx = ra.pts[a + 1][0],
            by = ra.pts[a + 1][1];
          const cx = rb.pts[b][0],
            cy = rb.pts[b][1],
            dx = rb.pts[b + 1][0],
            dy = rb.pts[b + 1][1];
          const r1x = bx - ax,
            r1y = by - ay;
          const r2x = dx - cx,
            r2y = dy - cy;
          const denom = r1x * r2y - r1y * r2x;
          if (Math.abs(denom) < 1e-9) continue;
          const t = ((cx - ax) * r2y - (cy - ay) * r2x) / denom;
          const u = ((cx - ax) * r1y - (cy - ay) * r1x) / denom;
          const EPS = 0.03;
          if (t <= EPS || t >= 1 - EPS || u <= EPS || u >= 1 - EPS) continue;
          const x = ax + t * r1x;
          const y = ay + t * r1y;
          const key = `${x.toFixed(1)},${y.toFixed(1)}`;
          if (seen.has(key)) continue;
          if (nearBajante(x, y)) continue;
          seen.add(key);
          out.push({ x, y, ra, rb, a, b });
        }
      }
    }
  }
  return out;
}

const huella = (c: {
  x: number;
  y: number;
  ra: PlanoRamal;
  rb: PlanoRamal;
  a: number;
  b: number;
}) => `${c.ra.id}:${c.a}-${c.rb.id}:${c.b}@${c.x.toFixed(3)},${c.y.toFixed(3)}`;

describe('crucesEntreRedes · paridad con el barrido ingenuo', () => {
  it('320 ramales: mismos cruces y mismo orden', () => {
    const eng = engineCon(fixtureRamales());
    const optimos = crucesEntreRedes(eng);
    const ingenuos = crucesIngenuos(eng);
    expect(ingenuos.length).toBeGreaterThan(100); // el fixture sí ejercita cruces
    expect(optimos.map(huella)).toEqual(ingenuos.map(huella));
  });

  it('con bajantes encima de cruces y una red oculta: la paridad se mantiene', () => {
    const eng = engineCon(fixtureRamales(280, 777));
    eng._hiddenNets.add('gas');
    const primeros = crucesIngenuos(eng).slice(0, 8);
    expect(primeros.length).toBe(8);
    eng.bajantes = primeros.map(
      (c, i) =>
        ({
          id: `B${i}`,
          net: 'san',
          x: c.x,
          y: c.y,
          pisoBase: 'P1',
          desplazamientos: {},
        }) as unknown as PlanoBajante,
    );
    const optimos = crucesEntreRedes(eng);
    expect(optimos.map(huella)).toEqual(crucesIngenuos(eng).map(huella));
    // El filtro de bajantes sí actuó: ningún cruce dibujado queda a <10 de un bajante.
    for (const c of optimos) {
      for (const b of eng.bajantes) {
        expect(Math.hypot(b.x - c.x, b.y - c.y)).toBeGreaterThanOrEqual(10 - 1e-6);
      }
    }
  });

  it('con tributarios, bajantes desplazados y fantasmas: la paridad se mantiene', () => {
    const eng = engineCon(fixtureRamales(300, 999));
    const base = crucesIngenuos(eng);
    eng.bajantes = base.slice(0, 5).map(
      (c, i) =>
        ({
          id: `B${i}`,
          net: 'san',
          x: c.x,
          y: c.y,
          pisoBase: 'P1',
          desplazamientos: { P1: { dx: i % 2 ? 4 : 0, dy: i % 2 ? -3 : 0 } },
        }) as unknown as PlanoBajante,
    );
    eng.crossFloorGhosts = base.slice(5, 9).map((c) => ({
      id: `G${c.x}`,
      net: 'rci',
      x: c.x + 2,
      y: c.y - 2,
    })) as never;
    const optimos = crucesEntreRedes(eng);
    expect(optimos.length).toBeLessThan(base.length); // bajantes/fantasmas sí filtraron
    expect(optimos.map(huella)).toEqual(crucesIngenuos(eng).map(huella));
  });

  it('la lista cacheada se reutiliza hasta que sube la revisión', () => {
    const eng = engineCon([
      ramal('A', 'af', [
        [0, 0],
        [100, 100],
      ]),
      ramal('B', 'san', [
        [0, 100],
        [100, 0],
      ]),
    ]);
    expect(crucesEntreRedes(eng)).toHaveLength(1);
    // Geometría nueva SIN invalidar: la revisión manda (misma doctrina que frameIndex).
    eng.ramales.push(
      ramal('C', 'ac', [
        [0, 25],
        [100, 25],
      ]),
    );
    expect(crucesEntreRedes(eng)).toHaveLength(1);
    invalidarIndiceGeometria(eng);
    const despues = crucesEntreRedes(eng);
    expect(despues.length).toBeGreaterThan(1);
    expect(despues.map(huella)).toEqual(crucesIngenuos(eng).map(huella));
  });
});

describe('renderNetCrossings · dibujo', () => {
  it('dibuja un arco de salto por cruce', () => {
    const eng = engineCon([
      ramal('A', 'af', [
        [0, 0],
        [100, 100],
      ]),
      ramal('B', 'san', [
        [0, 100],
        [100, 0],
      ]),
    ]);
    Object.assign(eng, {
      zoom: 1,
      lineWidthScale: 1,
      realMmToCanvasPx: (mm: number) => mm,
      toCvs: (x: number, y: number) => ({ x, y }),
    });
    let arcos = 0;
    const ctx = {
      save() {},
      restore() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
      arc() {
        arcos++;
      },
      globalCompositeOperation: 'source-over',
      lineWidth: 0,
      lineCap: 'butt',
      strokeStyle: '',
    } as unknown as CanvasRenderingContext2D;
    renderNetCrossings(ctx, eng);
    expect(arcos).toBe(1);
  });
});
