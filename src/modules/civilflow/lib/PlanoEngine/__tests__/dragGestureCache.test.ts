import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { IPlanoEngineCore } from '../PlanoState.ts';
import { dragVertex } from '../drags/dragVertex.ts';

// Espía del constructor de índices: los gestos deben reutilizarlos, no rearmarlos por cuadro.
vi.mock('../engineIndices.ts', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../engineIndices.ts')>();
  return { ...mod, indicesDeMotor: vi.fn(mod.indicesDeMotor) };
});

import { indicesDeMotor } from '../engineIndices.ts';
import { dragMultiSelect } from '../drags/dragMultiSelect.ts';

/** Motor mínimo para los arrastres: coordenadas de plano = coordenadas dadas (sin cámara). */
function makeEngine(): IPlanoEngineCore {
  return {
    ramales: [],
    bajantes: [],
    textAnnots: [],
    areas: [],
    guideLines: [],
    dims: [],
    multiSel: [],
    selId: null,
    zoom: 1,
    _hiddenNets: new Set<string>(),
    nivelActual: null,
    snapMode: false,
    toPlane: (x: number, y: number) => ({ x, y }),
    pxToM: (px: number) => px,
    scheduleRender: () => {},
    render: () => {},
  } as unknown as IPlanoEngineCore;
}

/** Contexto del dispatcher de arrastre para dragVertex. */
function ctxDe(eng: IPlanoEngineCore) {
  return {
    ramalesPorId: new Map(eng.ramales.map((r) => [r.id, r])),
    bajantesQueReciben: new Map(),
  };
}

describe('dragVertex: componente conectado del gesto', () => {
  it('mueve TODOS los ramales que comparten el vértice, con el mismo delta en cada mousemove', () => {
    const eng = makeEngine();
    const r1 = {
      id: 'R1',
      net: 'af',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [100, 0],
      ],
    };
    const r2 = {
      id: 'R2',
      net: 'af',
      tipo: 'ramal',
      pts: [
        [100, 0],
        [100, 100],
      ],
    };
    const r3 = {
      id: 'R3',
      net: 'af',
      tipo: 'ramal',
      pts: [
        [100, 0],
        [50, -50],
      ],
    };
    eng.ramales = [r1, r2, r3] as never;
    eng.ptDrag = { id: 'R1', ptIdx: 1 } as never;
    const ctx = ctxDe(eng);

    dragVertex(eng, 130, 0, ctx);
    expect(r1.pts[1]).toEqual([130, 0]);
    expect(r2.pts[0]).toEqual([130, 0]);
    expect(r3.pts[0]).toEqual([130, 0]);

    // Segundo mousemove: el componente ya resuelto recibe el NUEVO delta (no se re-BFS).
    dragVertex(eng, 150, 30, ctx);
    expect(r1.pts[1]).toEqual([150, 30]);
    expect(r2.pts[0]).toEqual([150, 30]);
    expect(r3.pts[0]).toEqual([150, 30]);
    // Los vértices ajenos a la unión no se tocan.
    expect(r2.pts[1]).toEqual([100, 100]);
    expect(r3.pts[1]).toEqual([50, -50]);
  });

  it('un punto del frente sobre el CUERPO de otro ramal traslada ese ramal completo', () => {
    const eng = makeEngine();
    const r1 = {
      id: 'R1',
      net: 'af',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [50, 0],
      ],
    };
    const r2 = {
      id: 'R2',
      net: 'af',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [100, 0],
      ],
    };
    eng.ramales = [r1, r2] as never;
    eng.ptDrag = { id: 'R1', ptIdx: 1 } as never;
    dragVertex(eng, 60, 0, ctxDe(eng));
    expect(r2.pts).toEqual([
      [10, 0],
      [110, 0],
    ]);
  });

  it('un contacto formado a mitad del gesto entra al componente (paridad con HEAD)', () => {
    const eng = makeEngine();
    const r1 = {
      id: 'R1',
      net: 'af',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [100, 0],
      ],
    };
    const r2 = {
      id: 'R2',
      net: 'af',
      tipo: 'ramal',
      pts: [
        [200, 0],
        [300, 0],
      ],
    };
    eng.ramales = [r1, r2] as never;
    eng.ptDrag = { id: 'R1', ptIdx: 1 } as never;
    const ctx = ctxDe(eng);
    // Primer movimiento: la punta queda lejos de R2 → el componente no lo incluye.
    dragVertex(eng, 150, 0, ctx);
    // Segundo movimiento: la punta llega al vértice de R2; el BFS cacheado debe re-armarse.
    dragVertex(eng, 200, 0, ctx);
    expect(r1.pts[1]).toEqual([200, 0]);
    expect(r2.pts[0]).toEqual([250, 0]); // recibe el delta del cuadro en que se formó el contacto
    expect(r2.pts[1]).toEqual([300, 0]);
  });

  it('deshacer (colecciones clonadas) re-arma el componente y mueve los clones vivos', () => {
    const eng = makeEngine();
    const r1 = {
      id: 'R1',
      net: 'af',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [100, 0],
      ],
    };
    const r2 = {
      id: 'R2',
      net: 'af',
      tipo: 'ramal',
      pts: [
        [100, 0],
        [100, 100],
      ],
    };
    eng.ramales = [r1, r2] as never;
    eng.ptDrag = { id: 'R1', ptIdx: 1 } as never;
    dragVertex(eng, 130, 0, ctxDe(eng));
    expect(r2.pts[0]).toEqual([130, 0]);
    // restoreSnapshot de undo: reemplaza TODAS las colecciones por clones estructurales.
    eng.ramales = structuredClone(eng.ramales) as never;
    const r1b = eng.ramales.find((r) => r.id === 'R1')!;
    const r2b = eng.ramales.find((r) => r.id === 'R2')!;
    expect(r1b).not.toBe(r1);
    dragVertex(eng, 150, 0, ctxDe(eng));
    expect(r1b.pts[1]).toEqual([150, 0]);
    // El clon vecino recibe el delta; antes se movía el objeto huérfano de la caché.
    expect(r2b.pts[0]).toEqual([150, 0]);
  });
});

describe('dragMultiSelect: índices por gesto', () => {
  beforeEach(() => vi.clearAllMocks());

  function engineConRamal() {
    const eng = makeEngine();
    const r = {
      id: 'R1',
      pts: [
        [0, 0],
        [10, 0],
      ],
      labelX: 5,
      labelY: 0,
      labelAngle: 0,
    };
    eng.ramales = [r] as never;
    return { eng, r };
  }

  it('posiciones ABSOLUTAS desde los originales en cada mousemove (sin acumular)', () => {
    const { eng, r } = engineConRamal();
    eng.multiDrag = {
      startX: 0,
      startY: 0,
      origData: {
        R1: {
          type: 'ramal',
          origPts: [
            [0, 0],
            [10, 0],
          ],
          origLabelX: 5,
          origLabelY: 0,
          origLabelAngle: 0,
        },
      },
    } as never;
    dragMultiSelect(eng, 5, 5);
    expect(r.pts).toEqual([
      [5, 5],
      [15, 5],
    ]);
    expect(r.labelX).toBe(10);
    dragMultiSelect(eng, 10, 10);
    expect(r.pts).toEqual([
      [10, 10],
      [20, 10],
    ]);
    expect(r.labelX).toBe(15);
  });

  it('arma los 6 mapas UNA vez por gesto y los reutiliza en cada mousemove', () => {
    const { eng } = engineConRamal();
    const origData = {
      R1: {
        type: 'ramal',
        origPts: [
          [0, 0],
          [10, 0],
        ],
        origLabelX: 5,
        origLabelY: 0,
      },
    };
    eng.multiDrag = { startX: 0, startY: 0, origData } as never;
    dragMultiSelect(eng, 1, 1);
    dragMultiSelect(eng, 2, 2);
    dragMultiSelect(eng, 3, 3);
    expect(indicesDeMotor).toHaveBeenCalledTimes(1);

    // Gesto NUEVO (objeto nuevo) → un índice nuevo.
    eng.multiDrag = { startX: 0, startY: 0, origData } as never;
    dragMultiSelect(eng, 4, 4);
    expect(indicesDeMotor).toHaveBeenCalledTimes(2);
  });

  it('deshacer (colecciones clonadas) re-arma los índices', () => {
    const { eng } = engineConRamal();
    const origData = {
      R1: {
        type: 'ramal',
        origPts: [
          [0, 0],
          [10, 0],
        ],
        origLabelX: 5,
        origLabelY: 0,
      },
    };
    eng.multiDrag = { startX: 0, startY: 0, origData } as never;
    dragMultiSelect(eng, 5, 5);
    expect(indicesDeMotor).toHaveBeenCalledTimes(1);
    // restoreSnapshot de undo: la colección viva es otra.
    eng.ramales = structuredClone(eng.ramales) as never;
    dragMultiSelect(eng, 6, 6);
    expect(indicesDeMotor).toHaveBeenCalledTimes(2);
    expect(eng.ramales[0].pts).toEqual([
      [6, 6],
      [16, 6],
    ]);
  });
});
