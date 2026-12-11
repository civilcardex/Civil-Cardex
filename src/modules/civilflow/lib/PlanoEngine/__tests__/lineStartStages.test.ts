import { describe, it, expect } from 'vitest';
import {
  handleLineDown,
  anclarABajante,
  cerrarPorProximidad,
  validarAngulosTrazo,
} from '../lineTool.ts';
import { handleKeyDown } from '../handleKeyDown.ts';
import { finishRamal as terminarRamal } from '../finishRamal.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

// Caracterización de handleLineDown (punto 2 de la Ronda 5): fija la conducta ACTUAL de las
// etapas de arranque antes de extraerlas. Cualquier refactor debe mantener estos casos.

function mkRamal(
  id: string,
  net: string,
  pts: number[][],
  extra: Partial<PlanoRamal> = {},
): PlanoRamal {
  return {
    id,
    net,
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: 0,
    label: id,
    ini: '',
    fin: '',
    piso: '1',
    dz: '',
    uc: 0,
    material: '',
    diametro: '',
    bloqueado: false,
    ...extra,
  } as PlanoRamal;
}

function makeEngine(ramales: PlanoRamal[], net = 'af') {
  const status: string[] = [];
  const alerts: string[] = [];
  const engine = {
    ramales,
    bajantes: [],
    dims: [],
    textAnnots: [],
    areas: [],
    crossFloorGhosts: [],
    guideLines: [],
    selId: null,
    activeNet: net,
    tipoTramo: 'ramal',
    padreTributario: null,
    tool: 'line',
    activeRamal: null,
    snapMode: false,
    zoom: 1,
    _hiddenNets: new Set(),
    _netCounts: { [net]: { ramal: 10, tributario: 0 } },
    _ramalDefaults: { material: '', diametro: '', pendiente: 0 },
    nivelActual: { label: 'P1', n: 1, npt: 0 },
    _ventFirstSegDir: null,
    pxToM: (px: number) => px,
    getBajantesFantasma: () => [],
    toPlane: (x: number, y: number) => ({ x, y }),
    toCvs: (x: number, y: number) => ({ x, y }),
    mm2cvs: (mm: number) => mm,
    realMmToCanvasPx: (mm: number) => mm,
    snapToExisting: () => null,
    snapAngle: (_x: number, _y: number, px: number, py: number) => ({ x: px, y: py }),
    _snapToSegment: () => null,
    render: () => {},
    _emitSelect: () => {},
    _emitStatus: (s: string) => status.push(s),
    _markDirty: () => {},
    triggerAlert: (t: string, m?: string) => alerts.push(`${t}: ${m ?? ''}`),
    _renumberRamales: () => {},
    _renumberBajantes: () => {},
    _renumberMontantes: () => {},
    _renumberAreas: () => {},
    _emitDelete: () => {},
    scheduleRender: () => {},
  } as unknown as IPlanoEngineCore;
  return { engine, status, alerts };
}

describe('handleLineDown · etapa de arranque (caracterización)', () => {
  it('af: clic en el extremo final continúa el ramal existente', () => {
    const { engine, status } = makeEngine(
      [
        mkRamal('RAF1', 'af', [
          [0, 0],
          [100, 0],
        ]),
      ],
      'af',
    );
    handleLineDown(engine, 100, 0);
    expect(engine.activeRamal?.id).toBe('RAF1');
    expect(status.at(-1)).toContain('Continuando ramal: RAF1');
  });

  it('rci: el mismo clic NO continúa — todo trazo nace nuevo', () => {
    const { engine, status } = makeEngine(
      [
        mkRamal('RRCI1', 'rci', [
          [0, 0],
          [100, 0],
        ]),
      ],
      'rci',
    );
    handleLineDown(engine, 100, 0);
    expect(engine.activeRamal).toBeTruthy();
    expect(engine.activeRamal?.id).toBeUndefined();
    expect(status.join('\n')).not.toContain('Continuando ramal');
  });

  it('clic sobre el CUERPO de un ramal: no inicia y avisa', () => {
    const { engine, status } = makeEngine(
      [
        mkRamal('RS1', 'san', [
          [0, 0],
          [100, 0],
        ]),
      ],
      'san',
    );
    engine._snapToSegment = () => ({ x: 50, y: 0 });
    handleLineDown(engine, 50, 1);
    expect(engine.activeRamal).toBeNull();
    expect(status.at(-1)).toContain('No puedes iniciar un ramal sobre un segmento');
  });

  it('clic en espacio libre: inicia un trazo NUEVO en el punto', () => {
    const { engine } = makeEngine([], 'af');
    handleLineDown(engine, 40, 25);
    expect(engine.activeRamal).toBeTruthy();
    expect(engine.activeRamal?.pts).toEqual([[40, 25]]);
    expect(engine.activeRamal?.net).toBe('af');
  });
});

describe('etapas extraídas · prueba directa', () => {
  const activo = (net: string, pts: number[][]) =>
    ({ net, tipo: 'ramal', padre: null, pts, totalL: 0 }) as never;

  it('cerrarPorProximidad: lejos de ambos extremos no cierra', () => {
    const { engine } = makeEngine([], 'af');
    engine.activeRamal = activo('af', [
      [0, 0],
      [100, 0],
    ]);
    expect(cerrarPorProximidad(engine, { x: 50, y: 50 })).toBe(false);
  });

  it('anclarABajante: sin snap lleva el extremo al centro del bajante', () => {
    const { engine } = makeEngine([], 'af');
    engine.activeRamal = activo('af', [
      [0, 0],
      [50, 0],
    ]);
    engine.bajantes = [
      { id: 'B1', net: 'af', tipo: 'bajante', x: 60, y: 5, desplazamientos: {} },
    ] as never;
    expect(anclarABajante(engine, { x: 52, y: 2 }, [50, 0], { x: 52, y: 2 })).toEqual({
      pt: { x: 60, y: 5 },
      enBajante: true,
    });
  });

  it('validarAngulosTrazo: recto pasa; giro fuerte en san se rechaza con alerta', () => {
    const { engine, alerts } = makeEngine([], 'san');
    engine.activeRamal = activo('san', [
      [0, 0],
      [100, 0],
    ]);
    expect(validarAngulosTrazo(engine, { x: 200, y: 0 }, false, false)).toBe(false);
    expect(validarAngulosTrazo(engine, { x: 100, y: 100 }, false, false)).toBe(true);
    expect(alerts.join('\n')).toContain('Ángulo no recomendado');
  });
});

describe('H-04 · trazado completo por teclado: montante → vértices → cerrar', () => {
  function tecla(k: string, shiftKey = false): KeyboardEvent {
    return {
      key: k,
      shiftKey,
      target: { tagName: 'CANVAS' },
      preventDefault: () => {},
    } as unknown as KeyboardEvent;
  }

  it('sin puntero: ancla en el montante, añade vértices con Shift+Flecha y cierra con Enter', () => {
    const { engine, status } = makeEngine(
      [
        mkRamal('RRCI1', 'rci', [
          [400, 0],
          [400, 100],
        ]),
      ],
      'rci',
    );
    (engine as unknown as { bajantes: unknown[] }).bajantes = [
      { id: 'B1', code: 'MRCI1', net: 'rci', x: 0, y: 0, recibeDeIds: [], alimentaIds: [] },
    ];
    const eng = engine as unknown as {
      mouseX: number;
      mouseY: number;
      finishRamal: () => boolean;
      scheduleRender: () => void;
    };
    eng.mouseX = 0;
    eng.mouseY = 5;
    eng.finishRamal = () => terminarRamal(engine);
    eng.scheduleRender = () => {};

    // Enter sin trazo: primer punto enganchado en el montante.
    handleKeyDown(engine, tecla('enter'));
    expect(engine.activeRamal?.pts[0]).toEqual([0, 0]);

    // Shift+Enter: vértices sucesivos en el cursor (flecha = 10 px por paso; a 30 px
    // del montante el snap de colocación ya no lo alcanza, igual que con el ratón).
    for (let i = 0; i < 3; i++) handleKeyDown(engine, tecla('arrowright'));
    handleKeyDown(engine, tecla('enter', true));
    expect(engine.activeRamal?.pts.at(-1)).toEqual([30, 0]);
    for (let i = 0; i < 3; i++) handleKeyDown(engine, tecla('arrowdown'));
    handleKeyDown(engine, tecla('enter', true));
    expect(engine.activeRamal?.pts.at(-1)).toEqual([30, 30]);

    // Enter: cierra creando el ramal.
    handleKeyDown(engine, tecla('enter'));
    expect(engine.activeRamal).toBeNull();
    expect(engine.ramales.some((r) => r.id !== 'RRCI1')).toBe(true);
    // El ancla se anunció por la región de estado.
    expect(status.join(' ')).toContain('ancla MRCI1');
  });
});
