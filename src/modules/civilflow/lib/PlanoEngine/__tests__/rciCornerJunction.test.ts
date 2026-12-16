import { makeEngine, terminarTrazo } from './rciJunctionFixtures.ts';
import { mkRamal } from './ramalFixtures.ts';
import { describe, it, expect, vi } from 'vitest';

import { planCodoCornerAt, drawRamalPath } from '../renderers/drawRamalPath.ts';
import { drawCornerCodoArc } from '../renderers/cornerElbowArc.ts';
import { pintaAccesoriosExtremos } from '../renderers/ramalJunctions.ts';
import type { DeclutterFrame } from '../labelDeclutter.ts';

// ESQUINAS rci (Red Contra Incendio) — extraídas de rciEndJunction.test.ts (plan 8.4):
// arco geométrico de 2 brazos, tee sin codo estampado, codo estampado al llegar a la punta y auto-arco.

describe('esquina rci: arco geométrico y codo estampado', () => {
  it('sin accesorio estampado, el arco se dibuja por GEOMETRÍA (esquina de 2 brazos)', () => {
    const a = mkRamal(
      'RRCI1',
      'rci',
      [
        [0, 0],
        [200, 0],
      ],
      { piso: '1' },
    );
    const b = mkRamal(
      'RRCI2',
      'rci',
      [
        [200, 0],
        [200, -150],
      ],
      { piso: '1' },
    );
    const engine = makeEngine([a, b]);
    const arc = vi.fn();
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc,
      stroke: vi.fn(),
      setLineDash: vi.fn(),
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'round',
    } as unknown as CanvasRenderingContext2D;
    expect(drawCornerCodoArc(ctx, engine, [200, 0], { x: 0, y: -1 }, false)).toBe(true);
    expect(arc).toHaveBeenCalled();
  });

  it('tee de 3 brazos: NO estampa codo (el símbolo es solo la tee)', () => {
    const arriba = mkRamal(
      'RRCI1',
      'rci',
      [
        [200, 0],
        [200, -300],
      ],
      { piso: '1' },
    );
    const abajo = mkRamal(
      'RRCI2',
      'rci',
      [
        [200, 0],
        [200, 300],
      ],
      { piso: '1' },
    );
    const engine = makeEngine([arriba, abajo]);
    terminarTrazo(engine, [
      [0, 0],
      [200, 0],
    ]);
    /* La llegada a la punta compartida FUSIONA con RRCI1 (un solo ramal en L; RRCI2
     * llega a ese vértice): sin codo estampado en ningún extremo ni en el vértice —
     * con 3 brazos el símbolo es solo la tee. */
    expect(engine.ramales).toHaveLength(2);
    expect(arriba.pts).toEqual([
      [0, 0],
      [200, 0],
      [200, -300],
    ]);
    expect(arriba.accesorioInicio).not.toBe('codo90rc');
    expect(abajo.accesorioInicio).not.toBe('codo90rc');
    expect(Object.values(arriba.accMed || {})).not.toContain('codo90rc');
    // Y la esquina geométrica tampoco se confunde con un codo: 3 brazos → null.
    expect(planCodoCornerAt(engine, [200, 0], false)).toBeNull();
  });

  it('el codo queda estampado en el vértice cuando el trazo llega a la punta (fusión)', () => {
    const horizontal = mkRamal(
      'RRCI1',
      'rci',
      [
        [0, 0],
        [200, 0],
      ],
      { piso: '1' },
    );
    const engine = makeEngine([horizontal]);
    terminarTrazo(engine, [
      [200, 150],
      [198, 0],
    ]);
    /* Fusionado: un solo ramal en L con el codo estampado en el vértice interior. */
    expect(engine.ramales).toHaveLength(1);
    expect(horizontal.pts).toEqual([
      [0, 0],
      [200, 0],
      [200, 150],
    ]);
    expect(horizontal.accMed?.accMed1).toBe('codo90rc');
  });
});

describe('auto-arco rci en esquina sin accesorio', () => {
  const makeCtx = (arc: ReturnType<typeof vi.fn>, lineTo: ReturnType<typeof vi.fn>) =>
    ({
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo,
      arc,
      stroke: vi.fn(),
      setLineDash: vi.fn(),
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'round',
    }) as unknown as CanvasRenderingContext2D;

  it('dos ramales en L: UN solo arco y el cuerpo se recorta a la tangente', () => {
    const a = mkRamal(
      'RRCI1',
      'rci',
      [
        [0, 0],
        [200, 0],
      ],
      { piso: '1' },
    );
    const b = mkRamal(
      'RRCI2',
      'rci',
      [
        [200, 0],
        [200, 200],
      ],
      { piso: '1' },
    );
    const engine = makeEngine([a, b]);
    const arc = vi.fn();
    pintaAccesoriosExtremos(makeCtx(arc, vi.fn()), engine, {} as DeclutterFrame);
    // Los dos ramales comparten el vértice: el arco se traza UNA vez.
    expect(arc).toHaveBeenCalledTimes(1);
    // Y el cuerpo de cada ramal se recorta hasta la tangente del arco (radio 1.5).
    const lineTo = vi.fn();
    drawRamalPath(makeCtx(vi.fn(), lineTo), a.pts, engine, '#000000');
    expect(lineTo).toHaveBeenCalledWith(198.5, 0);
  });

  it('tee de 3 ramales con codo persistido: no dibuja arcos de codo', () => {
    const a = mkRamal(
      'RRCI1',
      'rci',
      [
        [0, 0],
        [-200, 0],
      ],
      { piso: '1' },
    );
    const b = mkRamal(
      'RRCI2',
      'rci',
      [
        [0, 0],
        [200, 0],
      ],
      {
        piso: '1',
        accesorioInicio: 'codos_90_std',
      },
    );
    const c = mkRamal(
      'RRCI3',
      'rci',
      [
        [0, 0],
        [0, -200],
      ],
      { piso: '1' },
    );
    const engine = makeEngine([a, b, c]);
    const arc = vi.fn();
    pintaAccesoriosExtremos(makeCtx(arc, vi.fn()), engine, {} as DeclutterFrame);
    expect(arc).not.toHaveBeenCalled();
  });
});
