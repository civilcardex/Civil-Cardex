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

/** Motor mínimo de arranque: pxToM es identidad (1 px = 1 m en este fixture) y captura status/alerts para afirmar mensajes sin DOM. Ej: clic en [100,0] continúa RAF1 en af (Agua Fría). */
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

// Caracterización A-LINE del barrido del ÚLTIMO segmento (referencia manual para A-GUIDE):
// fija por la entrada real handleLineDown qué contactos alertan, cuáles se eximen y cuáles
// se agregan tal cual, antes de separar la detección a lineCrossings.ts.
describe('A-LINE · barrido del último segmento por handleLineDown', () => {
  it('cruce interior: pasar de largo por el cuerpo de otro ramal alerta y NO agrega el punto', () => {
    const { engine, alerts } = makeEngine(
      [
        mkRamal('RAF1', 'af', [
          [0, 0],
          [100, 0],
        ]),
      ],
      'af',
    );
    handleLineDown(engine, 50, 50);
    handleLineDown(engine, 50, -50); // cruza RAF1 en (50,0), interior de ambos tramos

    expect(alerts.some((a) => a.includes('Cruce de líneas no permitido'))).toBe(true);
    expect(engine.activeRamal?.pts).toEqual([[50, 50]]);
  });

  it('llegada a la punta: terminar EXACTO sobre el extremo ajeno NO es cruce y el punto se agrega', () => {
    const { engine, alerts } = makeEngine(
      [
        mkRamal('RAF1', 'af', [
          [0, 0],
          [100, 0],
        ]),
      ],
      'af',
    );
    handleLineDown(engine, 100, 50);
    handleLineDown(engine, 100, 0); // aterriza justo en la punta [100,0] de RAF1

    expect(alerts.some((a) => a.includes('Cruce de líneas no permitido'))).toBe(false);
    expect(engine.activeRamal?.pts).toEqual([
      [100, 50],
      [100, 0],
    ]);
  });

  it('paso por caja: el cruce que cae dentro del cuadro de una caja de la red NO alerta', () => {
    const { engine, alerts } = makeEngine(
      [
        mkRamal('RS1', 'san', [
          [0, 0],
          [200, 0],
        ]),
      ],
      'san',
    );
    // Sin cmToPlanePx en este mock, puntoEnCaja usa el semilado de reserva (40 px):
    // el cruce en (100,0) cae dentro del cuadro centrado en la caja.
    (engine as unknown as { bajantes: unknown[] }).bajantes.push({
      id: 'CAN1',
      code: 'CAN1',
      net: 'san',
      tipo: 'caja_san',
      x: 100,
      y: 0,
      recibeDeIds: [],
      alimentaIds: [],
      _circ: { x: 100, y: 0, r: 75 },
    });

    handleLineDown(engine, 100, 50);
    handleLineDown(engine, 100, -50); // cruza RS1 en (100,0), dentro de la caja

    expect(alerts.some((a) => a.includes('Cruce de líneas no permitido'))).toBe(false);
    expect(engine.activeRamal?.pts).toHaveLength(2);
  });

  it('tributario CON padre: cruzar un ramal que no es el padre alerta y no agrega el punto', () => {
    const { engine, alerts } = makeEngine(
      [
        mkRamal('RAF1', 'af', [
          [0, 0],
          [100, 0],
        ]),
        mkRamal('RAF2', 'af', [
          [0, 100],
          [200, 100],
        ]),
      ],
      'af',
    );
    engine.tipoTramo = 'tributario';
    engine.padreTributario = 'RAF1';

    handleLineDown(engine, 50, 150);
    handleLineDown(engine, 50, 50); // cruza RAF2 en (50,100): no es el padre ni tributario

    expect(alerts.some((a) => a.includes('Cruce de líneas no permitido'))).toBe(true);
    expect(engine.activeRamal?.pts).toEqual([[50, 150]]);
  });

  it('tributario SIN padre: el mismo cruce NO alerta en vivo y el punto se agrega', () => {
    const { engine, alerts } = makeEngine(
      [
        mkRamal('RAF2', 'af', [
          [0, 100],
          [200, 100],
        ]),
      ],
      'af',
    );
    engine.tipoTramo = 'tributario';
    engine.padreTributario = null;

    handleLineDown(engine, 50, 150);
    handleLineDown(engine, 50, 50); // cruza RAF2 en (50,100) sin padre seleccionado

    expect(alerts.some((a) => a.includes('Cruce de líneas no permitido'))).toBe(false);
    expect(engine.activeRamal?.pts).toHaveLength(2);
  });

  it('zoom distinto: el cruce interior alerta igual a zoom 0.5 y a zoom 2 (geometría en px de plano)', () => {
    for (const zoom of [0.5, 2]) {
      const { engine, alerts } = makeEngine(
        [
          mkRamal('RAF1', 'af', [
            [0, 0],
            [100, 0],
          ]),
        ],
        'af',
      );
      engine.zoom = zoom;

      handleLineDown(engine, 50, 50);
      handleLineDown(engine, 50, -50);

      expect(alerts.some((a) => a.includes('Cruce de líneas no permitido'))).toBe(true);
      expect(engine.activeRamal?.pts).toEqual([[50, 50]]);
    }
  });
});
