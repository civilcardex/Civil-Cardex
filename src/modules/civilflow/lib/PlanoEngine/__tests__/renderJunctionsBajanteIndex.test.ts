import { describe, it, expect } from 'vitest';
import { renderJunctions } from '../renderers/renderJunctions.ts';
import { invalidarIndiceGeometria } from '../renderers/frameIndex.ts';
import type { IPlanoEngineCore, PlanoBajante, PlanoRamal } from '../PlanoState.ts';

/**
 * `nearBajante` de las uniones ahora consulta un mapa de celdas por grupo y revisión (antes
 * cada vértice barría todos los bajantes). Lo que no puede cambiar: una unión ENCIMA de un
 * bajante del mismo grupo no dibuja símbolo; el resto sí.
 */

const ramal = (id: string, net: string, pts: number[][]): PlanoRamal =>
  ({ id, net, tipo: 'ramal', padre: null, pts, accMed: {} }) as unknown as PlanoRamal;

const bajante = (id: string, net: string, x: number, y: number): PlanoBajante =>
  ({
    id,
    net,
    x,
    y,
    pisoBase: 'P1',
    desplazamientos: {},
  }) as unknown as PlanoBajante;

function engineCon(bajantes: PlanoBajante[]): IPlanoEngineCore {
  return {
    ramales: [
      ramal('R1', 'san', [
        [0, 0],
        [100, 0],
        [200, 0],
      ]),
      ramal('R2', 'san', [
        [100, 0],
        [100, 50],
      ]),
    ],
    bajantes,
    crossFloorGhosts: [],
    _hiddenNets: new Set<string>(),
    nivelActual: { label: 'P1', n: 1, npt: 0 },
    zoom: 1,
    lineWidthScale: 1,
    mm2cvs: (mm: number) => mm,
    toCvs: (x: number, y: number) => ({ x, y }),
    getBajantesFantasma: () => [],
  } as unknown as IPlanoEngineCore;
}

function ctxGrabador() {
  const rec = { beginPath: 0 };
  const ctx = {
    save() {},
    restore() {},
    setLineDash() {},
    beginPath: () => rec.beginPath++,
    moveTo() {},
    lineTo() {},
    stroke() {},
    lineWidth: 0,
    strokeStyle: '',
    lineCap: '',
    lineJoin: '',
  } as unknown as CanvasRenderingContext2D;
  return { ctx, rec };
}

describe('renderJunctions · bajantes indexados por celda', () => {
  it('no dibuja la unión encima de un bajante del mismo grupo', () => {
    const eng = engineCon([bajante('B1', 'san', 100, 0)]);
    const { ctx, rec } = ctxGrabador();
    renderJunctions(ctx, eng);
    expect(rec.beginPath).toBe(0);
  });

  it('dibuja la unión si el bajante no está encima (y sí tras moverlo)', () => {
    const b = bajante('B1', 'san', 400, 400);
    const eng = engineCon([b]);
    const { ctx, rec } = ctxGrabador();
    renderJunctions(ctx, eng);
    expect(rec.beginPath).toBeGreaterThan(0);

    // Mover el bajante es geometría: sin invalidar el índice sirve lo viejo; con invalidar,
    // el mapa se rehace y la unión desaparece.
    b.x = 100;
    b.y = 0;
    invalidarIndiceGeometria(eng);
    const segundo = ctxGrabador();
    renderJunctions(segundo.ctx, eng);
    expect(segundo.rec.beginPath).toBe(0);
  });

  it('un bajante de OTRA red no tapa la unión', () => {
    const eng = engineCon([bajante('B1', 'af', 100, 0)]);
    const { ctx, rec } = ctxGrabador();
    renderJunctions(ctx, eng);
    expect(rec.beginPath).toBeGreaterThan(0);
  });

  it('cambiar de nivel sin invalidar re-indexa el fantasma (lvl en la clave de caché)', () => {
    const b = bajante('B1', 'san', 0, 0);
    b.desplazamientos = { P1: { dx: 100, dy: 0 }, P2: { dx: 400, dy: 0 } } as never;
    const eng = engineCon([b]);
    eng.getBajantesFantasma = () => [b];
    const uno = ctxGrabador();
    renderJunctions(uno.ctx, eng);
    // P1: el fantasma desplazado cae EXACTO sobre la unión (100,0) → no se dibuja.
    expect(uno.rec.beginPath).toBe(0);
    // Cambio de nivel SIN invalidar el índice (ruta syncEngine).
    eng.nivelActual = { label: 'P2', n: 2, npt: 0 };
    const dos = ctxGrabador();
    renderJunctions(dos.ctx, eng);
    // P2: el fantasma está en (400,0); la unión de (100,0) debe dibujarse.
    expect(dos.rec.beginPath).toBeGreaterThan(0);
  });
});
