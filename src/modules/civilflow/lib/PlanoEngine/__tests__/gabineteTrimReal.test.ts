// @vitest-environment jsdom
/** Reproducción con motor REAL: ramal horizontal que sale del montante y cruza el rectángulo del
 *  gabinete — ningún segmento de tubería debe cruzar el interior del glifo y el trazo debe cortarse
 *  en el borde del gabinete. */
import { describe, expect, it, beforeAll } from 'vitest';
import { installCanvasGlobals } from './canvasFixture.ts';
import PlanoEngineCtor from '../PlanoEngine.ts';

beforeAll(installCanvasGlobals);

interface Op {
  fn: string;
  args: unknown[];
}

function makeRecordingCanvas(ops: Op[]): HTMLCanvasElement {
  const estado: Record<string, unknown> = {};
  const record =
    (fn: string) =>
    (...args: unknown[]) => {
      ops.push({ fn, args });
    };
  const ctx = new Proxy(
    {},
    {
      get: (_t, key) => {
        if (key === 'canvas') return null;
        if (key === 'measureText') return () => ({ width: 10 });
        if (key === 'strokeStyle') return estado.strokeStyle;
        if (key === 'lineWidth') return estado.lineWidth;
        return record(String(key));
      },
      set: (_t, key, value) => {
        estado[String(key)] = value;
        ops.push({ fn: 'set:' + String(key), args: [value] });
        return true;
      },
    },
  );
  return {
    width: 800,
    height: 600,
    style: {},
    getContext: () => ctx,
    addEventListener: () => {},
    removeEventListener: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  } as unknown as HTMLCanvasElement;
}

describe('gabinete trim con motor real', () => {
  it('ningún trazo cruza el interior del gabinete y la tubería se corta en su borde', () => {
    const ops: Op[] = [];
    const canv = makeRecordingCanvas(ops);
    const cw = { addEventListener: () => {}, removeEventListener: () => {}, style: {} };
    const eng = new PlanoEngineCtor(cw as never, null, canv);
    (eng as unknown as { _onAlertCb: unknown })._onAlertCb = () => {};
    eng.loadWork(
      JSON.stringify({
        v: 7,
        scaleM: 0.5,
        definedScaleM: 0.5,
        ramales: [
          {
            id: 'RRCI6',
            net: 'rci',
            tipo: 'ramal',
            label: 'RRCI6',
            pts: [
              [600, 300],
              [200, 300],
            ],
            totalL: 4,
            material: 'Acero SCH 40',
            diametro: '6"',
            pendiente: 0,
            accMed: {},
          },
        ],
        bajantes: [
          {
            id: 'GAB1',
            code: 'GAB1',
            net: 'rci',
            tipo: 'gabinete',
            x: 400,
            y: 300,
            pisoBase: 'P1',
            recibeDeIds: [],
            alimentaIds: [],
          },
          {
            id: 'MRCI1_rci',
            code: 'MRCI1',
            net: 'rci',
            tipo: 'montante',
            x: 600,
            y: 300,
            direccion: 'sube',
            pisoBase: 'P1',
            recibeDeIds: [],
            alimentaIds: [],
          },
        ],
      }),
    );
    eng.zoom = 1;
    (eng as unknown as { pageW: number }).pageW = 800;
    (eng as unknown as { pageH: number }).pageH = 600;
    (eng as unknown as { activeNetworks: Set<string> }).activeNetworks = new Set(['rci']);
    (eng as unknown as { nivelActual: unknown }).nivelActual = { label: 'P1', n: 1, npt: 0 };
    ops.length = 0;
    eng.render();

    /* Rect de recorte en canvas: centro toCvs(400,300), w=realMmToCanvasPx(600)×1,2 (recorte
     * ensanchado hasta el borde de la caja visible, ped. usuario 2026-12-31). */
    const c = eng.toCvs(400, 300);
    const w = eng.realMmToCanvasPx(600) * 1.2;
    const rect = {
      x0: c.x - w / 2,
      x1: c.x + w / 2,
      y0: c.y - (w * 0.55) / 2,
      y1: c.y + (w * 0.55) / 2,
    };
    expect(w).toBeGreaterThan(10);
    expect(rect.x0).toBeLessThan(rect.x1);

    /* Reconstruye segmentos de tubería (color rci, lineWidth de ramal = 2·zoom) y verifica que
     * ninguno tenga interior dentro del rect, y que el corte quede en el borde derecho. */
    const estado: Record<string, unknown> = { strokeStyle: '#000', lineWidth: 1 };
    let pen: { x: number; y: number } | null = null;
    let crossing = 0;
    const pipeLines: Array<[number, number]> = [];
    for (const op of ops) {
      if (op.fn.startsWith('set:')) {
        estado[op.fn.slice(4)] = op.args[0];
        continue;
      }
      if (op.fn === 'moveTo') pen = { x: op.args[0] as number, y: op.args[1] as number };
      if (op.fn === 'lineTo' && pen) {
        const q = { x: op.args[0] as number, y: op.args[1] as number };
        if (estado.strokeStyle === '#F87171' && estado.lineWidth === 2) {
          pipeLines.push([pen.x, q.x]);
          for (let t = 0.01; t < 1; t += 0.01) {
            const x = pen.x + (q.x - pen.x) * t;
            const y = pen.y + (q.y - pen.y) * t;
            if (
              x > rect.x0 + 0.01 &&
              x < rect.x1 - 0.01 &&
              y > rect.y0 + 0.01 &&
              y < rect.y1 - 0.01
            )
              crossing++;
          }
        }
        pen = q;
      }
    }
    expect(crossing).toBe(0);
    /* El tubo se corta en el borde derecho del gabinete viniendo del montante (600). */
    expect(pipeLines.some(([x0, x1]) => x0 >= 599 && Math.abs(x1 - rect.x1) < 0.01)).toBe(true);
    /* Y reaparece en el borde izquierdo hasta el extremo remoto (200). */
    expect(pipeLines.some(([x0, x1]) => Math.abs(x0 - rect.x0) < 0.01 && x1 <= 200.01)).toBe(true);
  });
});
