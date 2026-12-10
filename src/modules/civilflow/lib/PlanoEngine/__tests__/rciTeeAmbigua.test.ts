import { describe, it, expect, vi } from 'vitest';
import { finishRamal, handleLineDown } from '../PlanoEngineDrawing.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';
import { clasificarUnionesRci } from '../intersectionTrim.ts';
import { resolverTeeRciPendiente } from '../rciTeeDecision.ts';
import { markDirty } from '../dirtyPipeline.ts';

// Nudos RCI (Red Contra Incendio) clasificados UNA sola vez (bloques 3.1/3.2 del plan RCI):
// - la tee inequívoca funciona en AMBOS ÓRDENES (tronco primero o ramal primero) con UN split
//   y sin alerta de «tee ambigua»;
// - el conector entre dos ramales parte AMBOS cuerpos (2 uniones claras, cada una evaluada
//   una vez) y el cruce de dos ramales colineales pide UNA decisión (sin bloquear el trazo);
// - los cruces en planta sin unión siguen sin unirse (alerta de cruce, sin split).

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
    piso: '',
    dz: '',
    uc: 0,
    material: '',
    diametro: '',
    bloqueado: false,
    ...extra,
  } as PlanoRamal;
}

function makeEngine(ramales: PlanoRamal[], net = 'rci'): IPlanoEngineCore {
  const engine = {
    ramales,
    bajantes: [],
    dims: [],
    textAnnots: [],
    areas: [],
    crossFloorGhosts: [],
    guideLines: [],
    selId: null,
    selectedGhostId: null,
    _isGhostSel: false,
    _hiddenNets: new Set(),
    _netCounts: { [net]: { ramal: 5, tributario: 0 } },
    activeNet: net,
    tipoTramo: 'ramal',
    padreTributario: null,
    tool: 'line',
    activeRamal: null,
    snapMode: true,
    zoom: 1,
    _ramalDefaults: { material: '', diametro: '', pendiente: 0 },
    nivelActual: { label: 'P1', n: 1, npt: 0 },
    _teeRciPendiente: null,
    pxToM: (px: number) => px,
    getBajantesFantasma: () => [],
    toPlane: (x: number, y: number) => ({ x, y }),
    toCvs: (x: number, y: number) => ({ x, y }),
    mm2cvs: (mm: number) => mm,
    snapToExisting: () => null,
    snapAngle: (_x: number, _y: number, px: number, py: number) => ({ x: px, y: py }),
    _snapToSegment: () => null,
    _ventFirstSegDir: null,
    render: () => {},
    _emitSelect: () => {},
    _emitStatus: () => {},
    _markDirty: () => {},
    triggerAlert: () => {},
    triggerTeeDecision: () => {},
    _renumberRamales: () => {},
    _renumberBajantes: () => {},
    _renumberMontantes: () => {},
    _renumberAreas: () => {},
    _emitDelete: () => {},
  } as unknown as IPlanoEngineCore;
  // El resolver REAL (el mismo que la clase PlanoEngine delega en rciTeeDecision.ts).
  (engine as unknown as { resolverTeeRci: (i: number) => void }).resolverTeeRci = (i: number) =>
    resolverTeeRciPendiente(engine, i);
  return engine;
}

function terminarTrazo(engine: IPlanoEngineCore, pts: number[][], piso = '1'): void {
  engine.activeRamal = {
    net: 'rci',
    tipo: 'ramal',
    padre: null,
    piso,
    pts,
  } as never;
  finishRamal(engine);
}

describe('tee rci en ambos órdenes (sin alerta ambigua, un solo split)', () => {
  it.each(['tronco', 'rama'])('orden %s último: 1 split, sin alertas', (ultimo) => {
    const rama = mkRamal(
      'RRCI1',
      'rci',
      [
        [100, -50],
        [100, 0],
      ],
      { piso: '1' },
    );
    const tronco = mkRamal(
      'RRCI2',
      'rci',
      [
        [0, 0],
        [220, 0],
      ],
      { piso: '1' },
    );
    const engine = makeEngine(ultimo === 'tronco' ? [tronco] : [rama]);
    const alerts: string[] = [];
    (engine as unknown as { triggerAlert: (t: string, m?: string) => void }).triggerAlert = (
      t,
      m,
    ) => alerts.push(`${t}: ${m}`);
    terminarTrazo(engine, ultimo === 'tronco' ? rama.pts : tronco.pts);

    expect(alerts).toEqual([]);
    expect(engine.ramales).toHaveLength(3); // previo + trazo nuevo + continuación del split
    const piezas = engine.ramales.map((r) => r.pts.map((p) => [...p]));
    expect(piezas).toContainEqual([
      [0, 0],
      [100, 0],
    ]);
    expect(piezas).toContainEqual([
      [100, 0],
      [220, 0],
    ]);
    // UN solo símbolo de nudo: el motor no guarda pendientes ni duplicados.
    expect(engine._teeRciPendiente).toBeNull();
  });
});

describe('conector entre dos ramales paralelos (una unión por extremo)', () => {
  it('aterriza a mitad de AMBOS: parte los dos cuerpos, sin decisión', () => {
    const engine = makeEngine([
      mkRamal(
        'RRCI1',
        'rci',
        [
          [0, -100],
          [150, -100],
        ],
        { piso: '1' },
      ),
      mkRamal(
        'RRCI2',
        'rci',
        [
          [0, 100],
          [150, 100],
        ],
        { piso: '1' },
      ),
    ]);
    const alerts: string[] = [];
    (engine as unknown as { triggerAlert: (t: string, m?: string) => void }).triggerAlert = (
      t,
      m,
    ) => alerts.push(`${t}: ${m}`);
    terminarTrazo(engine, [
      [50, -100],
      [50, 100],
    ]);

    expect(alerts).toEqual([]);
    // 2 previos + conector + 2 continuaciones (un split por extremo, cada unión una vez).
    expect(engine.ramales).toHaveLength(5);
    expect(engine.ramales.filter((r) => r.mergesFrom)).toHaveLength(2);
    expect(engine._teeRciPendiente).toBeNull();
  });

  it('aterriza en los EXTREMOS de ambos: se fusiona como continuación del primero (como en AF)', () => {
    const engine = makeEngine([
      mkRamal(
        'RRCI1',
        'rci',
        [
          [0, -100],
          [0, 0],
        ],
        { piso: '1' },
      ),
      mkRamal(
        'RRCI2',
        'rci',
        [
          [150, -100],
          [150, 0],
        ],
        { piso: '1' },
      ),
    ]);
    const alerts: string[] = [];
    (engine as unknown as { triggerAlert: (t: string, m?: string) => void }).triggerAlert = (
      t,
      m,
    ) => alerts.push(`${t}: ${m}`);
    terminarTrazo(engine, [
      [0, 0],
      [150, 0],
    ]);

    expect(alerts).toEqual([]); // antes bloqueaba con «Conexión sin salida»
    /* Continuación (ped. usuario 2026-12-09, como en AF): el trazo se extiende en RRCI1
     * hasta apoyar en RRCI2 — sin ramal nuevo ni split. */
    expect(engine.ramales).toHaveLength(2);
    const rr1 = engine.ramales.find((r) => r.id === 'RRCI1')!;
    expect(rr1.pts).toEqual([
      [0, -100],
      [0, 0],
      [150, 0],
    ]);
  });
});

/** Dos ramales colineales que se tocan en [100,0] + un tronco que pasa por ahí: el punto
 *  toca 3 trazos y hay 2 emparejamientos posibles (caso X). */
function engineCruz(): {
  engine: IPlanoEngineCore;
  alerts: string[];
  decisiones: { punto: number[]; opciones: string[] }[];
} {
  const engine = makeEngine([
    mkRamal(
      'RRCI1',
      'rci',
      [
        [100, -50],
        [100, 0],
      ],
      { piso: '1' },
    ),
    mkRamal(
      'RRCI3',
      'rci',
      [
        [100, 0],
        [100, 50],
      ],
      { piso: '1' },
    ),
  ]);
  const alerts: string[] = [];
  (engine as unknown as { triggerAlert: (t: string, m?: string) => void }).triggerAlert = (t, m) =>
    alerts.push(`${t}: ${m}`);
  const decisiones: { punto: number[]; opciones: string[] }[] = [];
  (
    engine as unknown as {
      triggerTeeDecision: (d: { punto: number[]; opciones: string[] }) => void;
    }
  ).triggerTeeDecision = (d) => decisiones.push(d);
  return { engine, alerts, decisiones };
}

/** Dos ramas verticales colineales contra DOS troncos horizontales distintos: ya no es una tee
 *  completa inequívoca (un solo tronco), así que el diálogo sigue siendo necesario. */
function engineCruzVariosTroncos() {
  const engine = makeEngine([
    mkRamal(
      'RRCI1',
      'rci',
      [
        [100, -50],
        [100, 0],
      ],
      { piso: '1' },
    ),
    mkRamal(
      'RRCI3',
      'rci',
      [
        [100, 0],
        [100, 50],
      ],
      { piso: '1' },
    ),
    mkRamal(
      'RRCI5',
      'rci',
      [
        [50, 0],
        [300, 0],
      ],
      { piso: '1' },
    ),
  ]);
  const decisiones: { punto: number[]; opciones: string[] }[] = [];
  (
    engine as unknown as {
      triggerTeeDecision: (d: { punto: number[]; opciones: string[] }) => void;
    }
  ).triggerTeeDecision = (d) => decisiones.push(d);
  return { engine, decisiones };
}

describe('tee completa de dos brazos colineales: se une sola, sin diálogo', () => {
  it('el trazo queda creado, el tronco se parte una sola vez y no queda pendiente', () => {
    const { engine, alerts, decisiones } = engineCruz();
    terminarTrazo(engine, [
      [0, 0],
      [220, 0],
    ]);

    expect(alerts).toEqual([]); // sin alerta bloqueante para rci
    const piezas = engine.ramales.map((r) => r.pts.map((p) => [...p]));
    expect(piezas).toContainEqual([
      [0, 0],
      [100, 0],
    ]);
    expect(piezas).toContainEqual([
      [100, 0],
      [220, 0],
    ]);
    expect(decisiones).toHaveLength(0); // YA no se pregunta: ambas ramas se unen
    expect(engine._teeRciPendiente).toBeNull();
    expect(engine.ramales.filter((r) => r.mergesFrom)).toHaveLength(1); // un solo split
    // El vértice de la unión queda en [100,0] con las 4 piezas tocándolo (codo → tee).
    expect(
      engine.ramales.filter((r) => r.pts.some((p) => Math.hypot(p[0] - 100, p[1]) < 0.5)),
    ).toHaveLength(4);
  });

  it('las demás redes conservan su alerta de tee ambigua (af)', () => {
    const engine = makeEngine(
      [
        mkRamal('RAF1', 'af', [
          [100, -50],
          [100, 0],
        ]),
        mkRamal('RAF3', 'af', [
          [100, 0],
          [100, 50],
        ]),
      ],
      'af',
    );
    const alerts: string[] = [];
    (engine as unknown as { triggerAlert: (t: string, m?: string) => void }).triggerAlert = (
      t,
      m,
    ) => alerts.push(`${t}: ${m}`);
    engine.activeRamal = {
      net: 'af',
      tipo: 'ramal',
      padre: null,
      piso: '1',
      pts: [
        [0, 0],
        [220, 0],
      ],
    } as never;
    finishRamal(engine);
    expect(alerts.some((a) => a.includes('tee ambigua'))).toBe(true);
    expect(engine.ramales).toHaveLength(2); // el trazo NO se creó
  });
});

describe('unión ambigua de verdad (varios troncos): UNA decisión al terminar el trazo', () => {
  it('pide UNA decisión: 0 parte el tronco elegido; -1 deja los trazos sin unir', () => {
    const { engine, decisiones } = engineCruzVariosTroncos();
    terminarTrazo(engine, [
      [0, 0],
      [220, 0],
    ]);
    expect(decisiones).toHaveLength(1);
    expect(decisiones[0].punto).toEqual([100, 0]);
    expect(decisiones[0].opciones.length).toBeGreaterThanOrEqual(2);
    expect(engine._teeRciPendiente!.candidatos.length).toBeGreaterThanOrEqual(2);

    engine.resolverTeeRci(0);
    expect(engine._teeRciPendiente).toBeNull();
    expect(engine.ramales.filter((r) => r.mergesFrom)).toHaveLength(1);

    const { engine: eng2 } = engineCruzVariosTroncos();
    terminarTrazo(eng2, [
      [0, 0],
      [220, 0],
    ]);
    eng2.resolverTeeRci(-1);
    expect(eng2._teeRciPendiente).toBeNull();
    expect(eng2.ramales.filter((r) => r.mergesFrom)).toHaveLength(0);
  });
});

describe('clasificarUnionesRci — agrupación por punto', () => {
  const dentro = () => false;

  it('2 emparejamientos colineales en el MISMO punto = 1 unión clara (unirTodas); en puntos distintos = 2 claras', () => {
    const vert1 = mkRamal('A', 'rci', [
      [100, -50],
      [100, 0],
    ]);
    const vert2 = mkRamal('B', 'rci', [
      [100, 0],
      [100, 50],
    ]);
    const cruz = clasificarUnionesRci(
      mkRamal('N', 'rci', [
        [0, 0],
        [220, 0],
      ]),
      [vert1, vert2],
      dentro,
    );
    expect(cruz).toHaveLength(1);
    expect(cruz[0].clara).toBe(true);
    expect(cruz[0].unirTodas).toBe(true);
    expect(cruz[0].candidatos).toHaveLength(2);

    const r1 = mkRamal('R1', 'rci', [
      [0, -100],
      [150, -100],
    ]);
    const r2 = mkRamal('R2', 'rci', [
      [0, 100],
      [150, 100],
    ]);
    const conector = clasificarUnionesRci(
      mkRamal('C', 'rci', [
        [50, -100],
        [50, 100],
      ]),
      [r1, r2],
      dentro,
    );
    expect(conector).toHaveLength(2);
    expect(conector.every((u) => u.clara)).toBe(true);
  });

  it('cruce sin unión (otra red u otro piso) no produce candidatos', () => {
    const tronco = mkRamal(
      'N',
      'rci',
      [
        [0, 0],
        [220, 0],
      ],
      { piso: '1' },
    );
    const cruz = clasificarUnionesRci(
      tronco,
      [
        mkRamal(
          'X',
          'rci',
          [
            [100, -40],
            [100, 40],
          ],
          { piso: '1' },
        ),
      ],
      dentro,
    );
    expect(cruz).toHaveLength(0); // se atraviesa sin tocar extremos: sin unión
    const otraRed = clasificarUnionesRci(
      tronco,
      [
        mkRamal(
          'Y',
          'af',
          [
            [100, -50],
            [100, 0],
          ],
          { piso: '1' },
        ),
      ],
      dentro,
    );
    expect(otraRed).toHaveLength(0);
    const otroPiso = clasificarUnionesRci(
      tronco,
      [
        mkRamal(
          'Z',
          'rci',
          [
            [100, -50],
            [100, 0],
          ],
          { piso: '2' },
        ),
      ],
      dentro,
    );
    expect(otroPiso).toHaveLength(0);
  });
});

describe('cruce en planta sin unión (comportamiento conservado)', () => {
  it('un trazo que atraviesa otro rci a mitad dibuja la alerta de cruce y no agrega el tramo', () => {
    const engine = makeEngine([
      mkRamal('RRCI1', 'rci', [
        [0, 0],
        [200, 0],
      ]),
    ]);
    const alerts: string[] = [];
    (engine as unknown as { triggerAlert: (t: string, m?: string) => void }).triggerAlert = (
      t,
      m,
    ) => alerts.push(`${t}: ${m}`);
    handleLineDown(engine, 50, 50);
    handleLineDown(engine, 150, -50); // cruza el cuerpo de RRCI1 en (100,0), sin tocar extremos
    expect(alerts.some((a) => a.includes('Cruce de líneas no permitido'))).toBe(true);
    expect(engine.activeRamal!.pts).toHaveLength(1); // el tramo en cruce NO se agregó
  });
});

describe('resaltado de la unión pendiente (renderJunctions)', () => {
  it('dibuja el círculo de pendiente solo mientras haya decisión pendiente', async () => {
    const { renderJunctions } = await import('../renderers/renderJunctions.ts');
    const { engine } = engineCruzVariosTroncos();
    terminarTrazo(engine, [
      [0, 0],
      [220, 0],
    ]);
    Object.assign(engine, {
      zoom: 1,
      lineWidthScale: 1,
      mm2cvs: (mm: number) => mm,
      toCvs: (x: number, y: number) => ({ x, y }),
      getBajantesFantasma: () => [],
    });
    markDirty(engine);
    const arc = vi.fn();
    const ctx = {
      beginPath: vi.fn(),
      arc,
      save: vi.fn(),
      restore: vi.fn(),
      setLineDash: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    renderJunctions(ctx, engine);
    expect(arc).toHaveBeenCalledTimes(1); // el círculo discontinuo del punto resaltado
    engine.resolverTeeRci(-1);
    arc.mockClear();
    renderJunctions(ctx, engine);
    expect(arc).not.toHaveBeenCalled(); // resuelto → sin resaltado
  });
});
