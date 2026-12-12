// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest';
import type { IsoRamal, IsoBajante } from '../geometry.ts';
import { montar, ramalHacia, montante, t1DelEmpalme, UNION } from './elbowRenderTestHelpers.tsx';

// Repro real del codo 90° en la isometría (hook con canvas grabado): un montante/bajante con
// ramal conectado por fin=code debe dibujar SU arco de empalme y dejar el ramal RECORTADO en
// la tangencia; sin ramal conectado solo hay marcador (0 arcos del empalme).

beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.window)
    g.window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
      devicePixelRatio: 1,
    };
  (g as { devicePixelRatio?: number }).devicePixelRatio = 1;
});

describe('codo 90° en el render de isometría', () => {
  it('montante sube + ramal conectado: arco dibujado y ramal recortado en la tangencia', () => {
    const calls = montar(
      [
        ramalHacia(
          [
            [300, 100],
            [100, 100],
          ],
          'MAF1',
        ),
      ],
      [montante('sube')],
    );
    // El marcador círculo+triángulo añade 1 arc propio; el empalme añade su curva.
    expect(calls.filter((c) => c.op === 'arc').length).toBeGreaterThanOrEqual(1);
    expect(calls.filter((c) => c.op === 'bezierCurveTo')).toHaveLength(1);
    // El ramal NO llega al centro del montante (100,100): recortado antes de la tangencia.
    const lineTos = calls.filter((c) => c.op === 'lineTo').map((c) => c.args as number[]);
    expect(lineTos.some(([x, y]) => Math.abs(x - 100) < 0.5 && Math.abs(y - 100) < 0.5)).toBe(
      false,
    );
  });

  it('montante baja: mismo empalme, lado por donde el tubo sigue', () => {
    const calls = montar(
      [
        ramalHacia(
          [
            [300, 100],
            [100, 100],
          ],
          'MAF1',
        ),
      ],
      [montante('baja')],
    );
    expect(calls.filter((c) => c.op === 'bezierCurveTo')).toHaveLength(1);
  });

  it('sin ramal conectado: solo el marcador (1 arco), sin empalme', () => {
    const calls = montar([], [montante('sube')]);
    expect(calls.filter((c) => c.op === 'arc')).toHaveLength(1);
    expect(calls.filter((c) => c.op === 'bezierCurveTo')).toHaveLength(0);
  });
});

describe('varios ramales en el mismo bajante', () => {
  it('un arco de empalme por ramal, flecha fuera del abanico y vertical recortada UNA vez', () => {
    const calls = montar(
      [
        ramalHacia(
          [
            [300, 100],
            [100, 100],
          ],
          'MAF1',
        ),
        {
          ...ramalHacia(
            [
              [100, 250],
              [100, 100],
            ],
            'MAF1',
          ),
          id: 'RAF2',
        } as unknown as IsoRamal,
      ],
      [montante('sube')],
    );
    // Un empalme por ramal (antes solo el primero tenía codo).
    expect(calls.filter((c) => c.op === 'bezierCurveTo')).toHaveLength(2);
    // La flecha (círculo r=5) queda a R + r + 4 del vértice: ni sobre la curva ni sobre el tubo.
    const circulos = calls.filter((c) => c.op === 'arc' && (c.args as number[])[2] === 5);
    expect(circulos).toHaveLength(1);
    const [mx, my] = circulos[0].args as number[];
    expect(Math.hypot(mx - UNION.sx, my - UNION.sy)).toBeCloseTo(9 + 5 + 4, 4);
    // Con dos ramales simétricos la flecha cae RECTA hacia afuera del abanico (debajo de la
    // unión: las curvas van hacia arriba) — antes se sumaban las direcciones crudas y quedaba
    // sobre la vertical, dentro de las curvas.
    expect(mx).toBeCloseTo(UNION.sx, 4);
    expect(my).toBeCloseTo(UNION.sy + 18, 4);
    // La vertical arranca en la tangencia (R sobre el vértice), una sola vez: los empalmes
    // también hacen moveTo en T1 (por eso se descartan los que siguen con bezierCurveTo).
    const verticales = calls.filter((c, i) => {
      if (c.op !== 'moveTo') return false;
      const [x, y] = c.args as number[];
      return (
        Math.abs(x - UNION.sx) < 0.01 &&
        Math.abs(y - (UNION.sy - 9)) < 0.01 &&
        calls[i + 1]?.op === 'lineTo'
      );
    });
    expect(verticales).toHaveLength(1);
  });
});

describe('origenId sin vertical dibujada arriba', () => {
  it('el arco va hacia ABAJO (donde sigue el tubo) en vez de flotar sobre la unión', () => {
    const baj: IsoBajante = {
      ...(montante('baja') as object),
      id: 'BAN1',
      code: 'BAN1',
      tipo: 'bajante',
      origenId: '2|BAN1',
    } as unknown as IsoBajante;
    const calls = montar(
      [
        ramalHacia(
          [
            [300, 100],
            [100, 100],
          ],
          'BAN1',
        ),
      ],
      [baj],
    );
    const curvas = calls.filter((c) => c.op === 'bezierCurveTo');
    expect(curvas).toHaveLength(1);
    // La tangencia sobre el tubo queda DEBAJO de la unión (fd = abajo): la curva empalma con la
    // vertical visible, que baja desde el piso. Antes `origenId` forzaba 'arriba' y flotaba.
    expect(t1DelEmpalme(calls)[1]).toBeGreaterThan(UNION.sy);
    // Y la vertical se recorta en esa tangencia (arranca R debajo de la unión).
    const lineTos = calls.filter((c) => c.op === 'lineTo').map((c) => c.args as number[]);
    expect(
      lineTos.some(
        ([x, y]) => Math.abs(x - UNION.sx) < 0.01 && Math.abs(y - (UNION.sy + 9)) < 0.01,
      ),
    ).toBe(true);
  });
});
