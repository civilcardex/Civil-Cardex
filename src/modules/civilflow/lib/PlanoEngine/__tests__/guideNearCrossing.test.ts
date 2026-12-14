import { describe, it, expect, beforeAll, vi } from 'vitest';
import { Children, isValidElement } from 'react';
import { installCanvasGlobals, makeCanvas } from './canvasFixture.ts';
import PlanoEngineCtor from '../PlanoEngine.ts';
import type PlanoEngine from '../PlanoEngine.ts';
import type { PlanoGuideLine, PlanoRamal } from '../PlanoState.ts';
import { renderJunctions } from '../renderers/renderJunctions.ts';
import {
  findGuideCrossing,
  findGuideNearCrossing,
} from '../../../components/pdfViewer/drawingElementContextMenu/guideOps.ts';
import { GuideLineMenu } from '../../../components/pdfViewer/drawingElementContextMenu/guideLineMenu.tsx';
import { useDrawingElementContextMenu } from '../../../components/pdfViewer/drawingElementContextMenu/context.ts';

vi.mock('../../../components/pdfViewer/drawingElementContextMenu/context.ts', () => ({
  useDrawingElementContextMenu: vi.fn(),
}));

beforeAll(installCanvasGlobals);

/** Ramal rci (Red Contra Incendio) mínimo con los pts del caso; el anfitrión habitual es RRCI9. */
function mk(id: string, pts: number[][]) {
  return {
    id,
    net: 'rci',
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: 0,
    label: id,
    ini: '',
    fin: '',
    piso: '2',
    dz: '',
    uc: 0,
    labelX: 0,
    labelY: 0,
    labelAngle: 0,
    material: 'Acero SCH 40',
    diametro: '',
    pendiente: 2,
    bloqueado: false,
  };
}
/** Motor real con RRCI9 ya sembrado ([140,-100]→[140,100] por defecto), zoom 1 y alertas silenciadas; pasar pts cambia esa spine sin sembrar otro ramal. */
function makeEngine(
  pts = [
    [140, -100],
    [140, 100],
  ],
): PlanoEngine {
  const canv = makeCanvas();
  const cw = { addEventListener: () => {}, removeEventListener: () => {}, style: {} };
  const eng = new PlanoEngineCtor(cw as never, null, canv);
  (eng as unknown as { _onAlertCb: ((t: string, m: string) => void) | null })._onAlertCb = () => {};
  eng.activeNet = 'rci';
  (eng as unknown as { zoom: number }).zoom = 1;
  eng.nivelActual = { n: 2, label: 'P2', npt: 0 };
  eng.ramales.push(mk('RRCI9', pts) as PlanoRamal);
  eng._markDirty();
  return eng;
}

function crearDesdeGuia(eng: PlanoEngine, guide: PlanoGuideLine) {
  eng.guideLines.push(guide);
  vi.mocked(useDrawingElementContextMenu).mockReturnValue({
    element: guide,
    engineRef: { current: eng },
    setContextMenuState: vi.fn(),
  } as unknown as ReturnType<typeof useDrawingElementContextMenu>);
  const boton = Children.toArray(GuideLineMenu().props.children).find(
    (child) =>
      isValidElement<{ children: string }>(child) &&
      child.props.children === '+ Crear ramal a partir de línea guía',
  );
  if (!isValidElement<{ onClick: () => void }>(boton))
    throw new Error('Falta el botón Crear ramal');
  boton.props.onClick();
  return eng.ramales.find((r) => r.id === eng.selId);
}

describe('crear ramal desde guía — intersección con el anfitrión', () => {
  it.each([false, true])(
    'vertical entre dos puntas con una tee intermedia forma los dos codos (invertida=%s)',
    (invertida) => {
      const eng = makeEngine([
        [0, -100],
        [140, -100],
      ]);
      const inferior = mk('RRCI7', [
        [0, 100],
        [80, 100],
        [140, 100],
      ]) as PlanoRamal;
      inferior.accMed = { accMed1: 'rociador#31' };
      eng.ramales.push(
        mk('RRCI4', [
          [0, 0],
          [140, 0],
        ]) as PlanoRamal,
        inferior,
      );
      const pts: [number, number][] = [
        [140, -100],
        [140, 100],
      ];
      crearDesdeGuia(eng, { id: 'GL1', net: 'rci', pts: invertida ? pts.toReversed() : pts });
      expect(eng.ramales).toHaveLength(3);
      expect(eng.ramales[0].pts).toEqual([
        [0, -100],
        [140, -100],
        [140, 0],
      ]);
      expect(eng.ramales[0].accMed?.accMed1).toBe('codo90rc');
      expect(inferior.pts).toEqual([
        [0, 100],
        [80, 100],
        [140, 100],
        [140, 0],
      ]);
      expect(inferior.accMed).toEqual({ accMed1: 'rociador#31', accMed2: 'codo90rc' });
    },
  );

  it('punta corta (12 px antes del cuerpo): ancla en el cuerpo y parte el anfitrión', () => {
    const eng = makeEngine();
    const guide = {
      id: 'GL1',
      net: 'rci',
      pts: [
        [0, 0],
        [128, 0],
      ] as [number, number][],
    };
    expect(findGuideCrossing(eng, guide, 'rci')).toBeNull();
    expect(findGuideNearCrossing(eng, guide, 'rci')?.point).toEqual([140, 0]);
    const nuevo = crearDesdeGuia(eng, guide)!;
    const host = eng.ramales.find((r) => r.id === 'RRCI9')!;
    expect(host.pts).toEqual([
      [140, -100],
      [140, 0],
    ]);
    // El extremo quedó EXACTO sobre el cuerpo (la guía conserva su vértice intermedio colineal).
    expect(nuevo.pts[0]).toEqual([140, 0]);
    expect(nuevo.pts[nuevo.pts.length - 1]).toEqual([0, 0]);
    expect(eng.ramales).toHaveLength(3); // + downstream del split
  });

  it('punta pasada (overshoot): el cruce estricto parte igual', () => {
    const eng = makeEngine();
    const guide = {
      id: 'GL1',
      net: 'rci',
      pts: [
        [0, 0],
        [160, 0],
      ] as [number, number][],
    };
    crearDesdeGuia(eng, guide);
    const host = eng.ramales.find((r) => r.id === 'RRCI9')!;
    expect(host.pts).toEqual([
      [140, -100],
      [140, 0],
    ]);
    expect(eng.ramales).toHaveLength(3);
  });

  it('un cruce sobre un vértice recto intermedio parte el anfitrión en ese punto', () => {
    const eng = makeEngine([
      [140, -100],
      [140, 0],
      [140, 100],
    ]);
    const nuevo = crearDesdeGuia(eng, {
      id: 'GL1',
      net: 'rci',
      pts: [
        [0, 0],
        [160, 0],
      ],
    });

    expect(nuevo?.pts).toEqual([
      [140, 0],
      [0, 0],
    ]);
    expect(eng.ramales[0].pts).toEqual([
      [140, -100],
      [140, 0],
    ]);
    const continuacion = eng.ramales.find((r) => r.mergesFrom?.includes('RRCI9'));
    expect(continuacion?.pts).toEqual([
      [140, 0],
      [140, 100],
    ]);
    expect(continuacion?.mergesFrom).toContain(nuevo?.id);
  });

  it('el cruce real a 10 px del extremo conserva ambos brazos del anfitrión', () => {
    const eng = makeEngine();
    const nuevo = crearDesdeGuia(eng, {
      id: 'GL1',
      net: 'rci',
      pts: [
        [0, 90],
        [160, 90],
      ],
    });

    expect(nuevo?.pts[0]).toEqual([140, 90]);
    expect(eng.ramales[0].pts).toEqual([
      [140, -100],
      [140, 90],
    ]);
    expect(eng.ramales.find((r) => r.mergesFrom)?.pts).toEqual([
      [140, 90],
      [140, 100],
    ]);
  });

  it('una guía entre dos cuerpos divide los dos ramales', () => {
    const eng = makeEngine([
      [140, -100],
      [140, 0],
      [140, 100],
    ]);
    eng.ramales.push(
      mk('RRCI8', [
        [0, -100],
        [0, 100],
      ]) as PlanoRamal,
    );

    const nuevo = crearDesdeGuia(eng, {
      id: 'GL1',
      net: 'rci',
      pts: [
        [0, 0],
        [140, 0],
      ],
    });

    expect(eng.ramales).toHaveLength(5);
    const continuaciones = eng.ramales.filter((r) => r.mergesFrom?.includes(nuevo!.id));
    expect(continuaciones.map((r) => r.pts)).toEqual([
      [
        [0, 0],
        [0, 100],
      ],
      [
        [140, 0],
        [140, 100],
      ],
    ]);
  });

  it('una guía que recibe dos laterales conserva el tronco completo y dibuja dos tees', () => {
    const eng = makeEngine([
      [20, 0],
      [140, 0],
    ]);
    const lateral = mk('RRCI8', [
      [20, 90],
      [140, 90],
    ]);
    eng.ramales.push(lateral as PlanoRamal);

    const tronco = crearDesdeGuia(eng, {
      id: 'GL1',
      net: 'rci',
      pts: [
        [140, -80],
        [140, 180],
      ],
    });

    expect(tronco?.pts).toEqual([
      [140, -80],
      [140, 0],
    ]);
    expect(eng.ramales.filter((r) => r.mergesFrom).map((r) => r.pts)).toEqual([
      [
        [140, 0],
        [140, 90],
      ],
      [
        [140, 90],
        [140, 180],
      ],
    ]);
    expect(eng.ramales.find((r) => r.id === 'RRCI8')?.pts).toEqual([
      [20, 90],
      [140, 90],
    ]);

    const lineTo = vi.fn();
    renderJunctions(
      {
        beginPath() {},
        lineTo,
        moveTo() {},
        restore() {},
        save() {},
        setLineDash() {},
        stroke() {},
      } as unknown as CanvasRenderingContext2D,
      eng,
    );
    for (const y of [0, 90]) {
      const punto = eng.toCvs(140, y);
      expect(lineTo).toHaveBeenCalledWith(punto.x, punto.y);
    }
  });

  it('laterales con la punta 8 px pasada de la guía: el roce los apoya, parte el tronco y dibuja las tees', () => {
    const eng = makeEngine([
      [20, 0],
      [148, 0],
    ]);
    eng.ramales.push(
      mk('RRCI8', [
        [20, 90],
        [148, 90],
      ]) as PlanoRamal,
    );

    const tronco = crearDesdeGuia(eng, {
      id: 'GL1',
      net: 'rci',
      pts: [
        [140, -80],
        [140, 180],
      ],
    });

    // El tronco creado se desplazó a x=148 para pasar EXACTO por ambas puntas: fusionó
    // con RRCI8 en su punta [148,90] y quedó partido en [148,0] por el primer lateral.
    expect(tronco).toBeTruthy();
    expect(eng.ramales).toHaveLength(3);
    const enPunto0 = eng.ramales.filter((r) => r.pts.some((p) => p[0] === 148 && p[1] === 0));
    expect(enPunto0.length).toBeGreaterThanOrEqual(2);

    const lineTo = vi.fn();
    renderJunctions(
      {
        beginPath() {},
        lineTo,
        moveTo() {},
        restore() {},
        save() {},
        setLineDash() {},
        stroke() {},
      } as unknown as CanvasRenderingContext2D,
      eng,
    );
    const punto = eng.toCvs(148, 0);
    expect(lineTo).toHaveBeenCalledWith(punto.x, punto.y);
  });

  it.each([false, true])(
    'una guía que toca el extremo libre prolonga el mismo ramal (invertida=%s)',
    (invertida) => {
      const eng = makeEngine();
      const pts: PlanoGuideLine['pts'] = [
        [40, 100],
        [160, 100],
      ];
      const ramal = crearDesdeGuia(eng, {
        id: 'GL1',
        net: 'rci',
        pts: invertida ? pts.toReversed() : pts,
      });

      expect(ramal?.id).toBe('RRCI9');
      expect(ramal?.pts).toEqual([
        [140, -100],
        [140, 100],
        [40, 100],
      ]);
      expect(ramal?.accMed?.accMed1).toBe('codo90rc');
      expect(eng.ramales).toHaveLength(1);
      expect(eng.guideLines).toHaveLength(0);
    },
  );

  it('vertical largo desde guía que pasa laterales y termina en la punta del inferior: fusiona (codo 90 inferior)', () => {
    const eng = makeEngine([
      [-100, 80],
      [140, 80],
    ]);
    eng.ramales.push(
      mk('RRCI7', [
        [0, -50],
        [146, -50],
      ]) as PlanoRamal,
    );
    eng.ramales.push(
      mk('RRCI4', [
        [0, 50],
        [146, 50],
      ]) as PlanoRamal,
    );

    const extendido = crearDesdeGuia(eng, {
      id: 'GL1',
      net: 'rci',
      pts: [
        [140, -100],
        [140, 100],
      ],
    });

    // Fusionó en la punta del inferior y quedó PARTIDO en cada lateral que cruza:
    // el pedazo del destino conserva [140,80]→[140,50]; el resto son piezas nuevas.
    expect(extendido?.id).toBe('RRCI9');
    expect(extendido?.pts).toEqual([
      [-100, 80],
      [140, 80],
      [140, 50],
    ]);
    expect(eng.ramales).toHaveLength(5);
    expect(eng.guideLines).toHaveLength(0);
  });

  it('RRCI4 llega a la punta compartida spine+ROC26: fusiona con la spine y ROC26 llega (tee)', () => {
    /* Orig. usuario 2026-12-10: RRCI4 y RRCI9 deben quedar como UNO solo, al que llega
     * el otro ramal (ROC-26, ya dibujado con su extremo en el mismo punto). La spine
     * llega recortada a [140,50] vía makeEngine(pts) para que ambos extremos coincidan ahí. */
    const eng = makeEngine([
      [140, -100],
      [140, 50],
    ]);
    eng.ramales.push(
      mk('RRCI26', [
        [0, 80],
        [140, 80],
        [140, 50],
      ]) as PlanoRamal,
    );
    const resultado = crearDesdeGuia(eng, {
      id: 'GL1',
      net: 'rci',
      pts: [
        [0, 50],
        [150, 50],
      ],
    });

    expect(eng.ramales).toHaveLength(2);
    expect(resultado?.id).toBe('RRCI9');
    expect(resultado?.pts).toEqual([
      [140, -100],
      [140, 50],
      [0, 50],
    ]);
    // Sin codo estampado: en el vértice hay 3 brazos y el símbolo es la tee.
    expect(resultado?.accMed?.accMed1).toBeUndefined();
    const lineTo = vi.fn();
    renderJunctions(
      {
        beginPath() {},
        lineTo,
        moveTo() {},
        restore() {},
        save() {},
        setLineDash() {},
        stroke() {},
      } as unknown as CanvasRenderingContext2D,
      eng,
    );
    const punto = eng.toCvs(140, 50);
    expect(lineTo).toHaveBeenCalledWith(punto.x, punto.y);
  });

  it('lejos del cuerpo (40 px): sin cruce cercano y sin split', () => {
    const eng = makeEngine();
    const guide = {
      id: 'GL1',
      net: 'rci',
      pts: [
        [0, 0],
        [100, 0],
      ] as [number, number][],
    };
    expect(findGuideNearCrossing(eng, guide, 'rci')).toBeNull();
    crearDesdeGuia(eng, guide);
    const host = eng.ramales.find((r) => r.id === 'RRCI9')!;
    expect(host.pts).toEqual([
      [140, -100],
      [140, 100],
    ]);
  });
});
