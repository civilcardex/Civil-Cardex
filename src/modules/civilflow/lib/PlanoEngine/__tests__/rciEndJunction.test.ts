import { describe, it, expect, vi } from 'vitest';
import { finishRamal, handleLineDown } from '../PlanoEngineDrawing.ts';
import { indiceFrame } from '../renderers/frameIndex.ts';
import { planCodoCornerAt, drawRamalPath } from '../renderers/drawRamalPath.ts';
import { drawCornerCodoArc } from '../renderers/cornerElbowArc.ts';
import { pintaAccesoriosExtremos } from '../renderers/ramalJunctions.ts';
import { renderJunctions } from '../renderers/renderJunctions.ts';
import type { DeclutterFrame } from '../labelDeclutter.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

// PUNTAS rci (Red Contra Incendio) — ronda 2026-12-05:
// - EN VIVO: un cruce a < 3 px de una punta del ramal golpeado NO alerta; a > 3 px sí.
// - AL CERRAR: el trazo que llega/arranca a < 3 px de una punta ajena se apoya EXACTA en ella
//   (codo 90° de 2 brazos, sin tee ni muñón). La geometría AJENA no se mueve: una punta que
//   roza el cuerpo del trazo nuevo no se apoya ni gana vértice (antes sí, en silencio).
// - RECHAZO: si una validación posterior rechaza el trazo, sus puntas vuelven EXACTAS.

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
    _netCounts: { [net]: { ramal: 10, tributario: 0 } },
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
    realMmToCanvasPx: (mm: number) => mm,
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
  return engine;
}

function capturarAlertas(engine: IPlanoEngineCore): string[] {
  const alerts: string[] = [];
  (engine as unknown as { triggerAlert: (t: string, m?: string) => void }).triggerAlert = (t, m) =>
    alerts.push(`${t}: ${m}`);
  return alerts;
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

describe('cruce en vivo rci cerca de una punta', () => {
  it('cruza a 2 px de la punta final: NO alerta y el punto se agrega', () => {
    const engine = makeEngine([
      mkRamal('RRCI1', 'rci', [
        [0, 0],
        [200, 0],
      ]),
    ]);
    const alerts = capturarAlertas(engine);
    handleLineDown(engine, 198, 50);
    handleLineDown(engine, 198, -50); // cruza el cuerpo en [198,0], a 2 px de la punta [200,0]

    expect(alerts).toEqual([]);
    expect(engine.activeRamal!.pts).toHaveLength(2);
  });

  it('cruza a 2 px de la punta inicial: tampoco alerta', () => {
    const engine = makeEngine([
      mkRamal('RRCI1', 'rci', [
        [0, 0],
        [200, 0],
      ]),
    ]);
    const alerts = capturarAlertas(engine);
    handleLineDown(engine, 2, 50);
    handleLineDown(engine, 2, -50);

    expect(alerts).toEqual([]);
    expect(engine.activeRamal!.pts).toHaveLength(2);
  });

  it('cruza a 5 px de la punta: SIGUE alertando y no agrega el tramo', () => {
    const engine = makeEngine([
      mkRamal('RRCI1', 'rci', [
        [0, 0],
        [200, 0],
      ]),
    ]);
    const alerts = capturarAlertas(engine);
    handleLineDown(engine, 195, 50);
    handleLineDown(engine, 195, -50); // a 5 px de la punta: fuera de la tolerancia de 3
    expect(alerts.some((a) => a.includes('Cruce de líneas no permitido'))).toBe(true);
    expect(engine.activeRamal!.pts).toHaveLength(1);
  });
});

describe('llegada/arranque rci: el trazo se apoya en la punta ajena', () => {
  it('un cruce pasado a la derecha de un vértice intermedio se recorta y conserva los tres brazos', () => {
    const tronco = mkRamal(
      'RRCI9',
      'rci',
      [
        [140, -100],
        [140, 0],
        [140, 100],
      ],
      { piso: '1' },
    );
    const engine = makeEngine([tronco]);

    terminarTrazo(engine, [
      [0, 0],
      [190, 0],
    ]);

    const rama = engine.ramales.find((r) => r.id === engine.selId);
    const continuacion = engine.ramales.find((r) => r.mergesFrom?.includes('RRCI9'));
    expect(rama?.pts).toEqual([
      [0, 0],
      [140, 0],
    ]);
    expect(tronco.pts).toEqual([
      [140, -100],
      [140, 0],
    ]);
    expect(continuacion?.pts).toEqual([
      [140, 0],
      [140, 100],
    ]);
    expect(continuacion?.mergesFrom).toContain(rama?.id);
  });

  it('si el trazo se pasa a la derecha junto a la punta libre, forma un solo ramal en L', () => {
    const tronco = mkRamal(
      'RRCI9',
      'rci',
      [
        [140, -100],
        [140, 1],
      ],
      { piso: '1' },
    );
    const engine = makeEngine([tronco]);

    terminarTrazo(engine, [
      [0, 0],
      [155, 0],
    ]);

    expect(engine.ramales).toEqual([tronco]);
    expect(tronco.pts.slice(0, 2)).toEqual([
      [140, -100],
      [140, 1],
    ]);
    expect(tronco.pts[2][0]).toBeCloseTo(0, 2);
    expect(tronco.pts[2][1]).toBeCloseTo(1, 2);
    expect(tronco.accMed?.accMed1).toBe('codo90rc');
  });

  it('llega 3 px ANTES de la punta: se fusiona como continuación (empalme exacto, codo estampado)', () => {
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
    const alerts = capturarAlertas(engine);
    terminarTrazo(engine, [
      [200, 150],
      [198, 0],
    ]);

    expect(alerts).toEqual([]);
    /* Continuación (ped. usuario): un solo ramal en L con empalme exacto en la punta. */
    expect(engine.ramales).toHaveLength(1);
    expect(horizontal.pts).toEqual([
      [0, 0],
      [200, 0],
      [200, 150],
    ]);
    expect(horizontal.accMed?.accMed1).toBe('codo90rc');
    expect(engine._teeRciPendiente).toBeNull();
  });

  it('arranca 3 px DESPUÉS de la punta: se fusiona como continuación', () => {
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
    const alerts = capturarAlertas(engine);
    terminarTrazo(engine, [
      [202, 0],
      [200, -150],
    ]);

    expect(alerts).toEqual([]);
    expect(engine.ramales).toHaveLength(1);
    expect(horizontal.pts).toEqual([
      [0, 0],
      [200, 0],
      [200, -150],
    ]);
    expect(horizontal.accMed?.accMed1).toBe('codo90rc');
  });

  it('el codo se pinta en el MISMO render: el índice del frame se invalida antes de repintar', () => {
    // El índice ya existía con la geometría ANTERIOR (como en producción, donde el frame previo
    // lo dejó cacheado por _revFrame). Si el render corre ANTES de _markDirty, planCodoCornerAt
    // consulta el índice viejo, no ve los 2 brazos y el codo no se dibuja. Con la fusión el
    // quiebre es interior: el render debe ver ya el ramal fusionado con su codo estampado.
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
    let codoEnRender: string | undefined;
    engine.render = () => {
      codoEnRender = horizontal.accMed?.accMed1;
    };
    engine._markDirty = () => {
      const e = engine as unknown as { _revFrame?: number };
      e._revFrame = (e._revFrame ?? 0) + 1;
    };
    indiceFrame(engine); // índice con solo el ramal horizontal
    terminarTrazo(engine, [
      [200, 150],
      [198, 0],
    ]);
    expect(codoEnRender).toBe('codo90rc');
  });

  it('llega EXACTO a la punta (sin px de diferencia): se fusiona como continuación y el codo se dibuja', () => {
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
      [200, 0],
    ]);
    /* Continuación (ped. usuario): un solo ramal en L, sin ramal nuevo ni codo estampado. */
    expect(engine.ramales).toHaveLength(1);
    expect(horizontal.pts).toEqual([
      [0, 0],
      [200, 0],
      [200, 150],
    ]);
    /* El codo queda estampado en el vértice interior (el arco de esquina compartida ya no
     * aplica: hay un solo ramal). */
    expect(horizontal.accMed?.accMed1).toBe('codo90rc');
  });

  it('arranca EXACTO en la punta: se fusiona como continuación y el codo se dibuja', () => {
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
      [200, 0],
      [200, -150],
    ]);
    expect(engine.ramales).toHaveLength(1);
    expect(horizontal.pts).toEqual([
      [0, 0],
      [200, 0],
      [200, -150],
    ]);
    expect(horizontal.accMed?.accMed1).toBe('codo90rc');
  });

  it('varias ramas que terminan a 3 px del tronco: se apoyan, el tronco se parte y sale la tee', () => {
    // Tronco vertical primero; tres ramas horizontales terminan 3 px ANTES de su cuerpo
    // (sin snap exacto). Cada una se apoya en la proyección, el tronco se parte en cada
    // tee y renderJunctions dibuja el símbolo en los tres puntos.
    const engine = makeEngine([]);
    terminarTrazo(engine, [
      [200, 0],
      [200, 300],
    ]);
    terminarTrazo(engine, [
      [0, 75],
      [197, 75],
    ]);
    terminarTrazo(engine, [
      [0, 150],
      [197, 150],
    ]);
    terminarTrazo(engine, [
      [0, 225],
      [197, 225],
    ]);
    for (const y of [75, 150, 225]) {
      const rama = engine.ramales.find(
        (r) => r.accesorioFin === undefined && r.pts[0][0] === 0 && r.pts[0][1] === y,
      );
      expect(rama?.pts[rama.pts.length - 1]).toEqual([200, y]);
    }
    // Tronco partido en 4 piezas + 3 ramas.
    expect(engine.ramales).toHaveLength(7);
    const beginPath = vi.fn();
    const ctx = {
      beginPath,
      save() {},
      restore() {},
      setLineDash() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
      strokeStyle: '',
      lineWidth: 1,
      lineCap: '',
      lineJoin: '',
    } as unknown as CanvasRenderingContext2D;
    renderJunctions(ctx, engine);
    expect(beginPath).toHaveBeenCalledTimes(6); // símbolo + marcas por cada una de las 3 tees
  });

  it('rama a 15 px del tronco (zoom 1): se apoya (tolerancia del editor 20/zoom)', () => {
    const engine = makeEngine([]);
    terminarTrazo(engine, [
      [200, 0],
      [200, 300],
    ]);
    terminarTrazo(engine, [
      [0, 150],
      [185, 150],
    ]);
    const rama = engine.ramales.find((r) => r.pts[0][0] === 0)!;
    expect(rama.pts[rama.pts.length - 1]).toEqual([200, 150]);
    expect(engine.ramales).toHaveLength(3); // tronco partido en 2 + rama
  });

  it('rama a 45 px del tronco (zoom 1): fuera de tolerancia, no se toca', () => {
    const engine = makeEngine([]);
    terminarTrazo(engine, [
      [200, 0],
      [200, 300],
    ]);
    terminarTrazo(engine, [
      [0, 150],
      [155, 150],
    ]);
    const rama = engine.ramales.find((r) => r.pts[0][0] === 0)!;
    expect(rama.pts[rama.pts.length - 1]).toEqual([155, 150]);
    expect(engine.ramales).toHaveLength(2);
  });

  it('rama casi perpendicular a 30 px del tronco: se apoya (tol. duplicada) y parte el tronco', () => {
    const engine = makeEngine([]);
    terminarTrazo(engine, [
      [200, 0],
      [200, 300],
    ]);
    terminarTrazo(engine, [
      [0, 150],
      [170, 150],
    ]);
    const rama = engine.ramales.find((r) => r.pts[0][0] === 0)!;
    expect(rama.pts[rama.pts.length - 1]).toEqual([200, 150]);
    expect(engine.ramales).toHaveLength(3); // tronco partido en 2 + rama
  });

  it('ROCE: tronco dibujado después junto a la punta de una rama — se apoya, parte y se endereza', () => {
    // Rama primero, terminando 2 px antes de la futura vertical. El tronco nuevo pasa por
    // su punta pero el tramo de arriba viene torcido (185,300): al cerrar, la punta de la
    // rama se apoya en el tronco y el quiebre casi recto se endereza a vertical exacto.
    const engine = makeEngine([]);
    terminarTrazo(engine, [
      [0, 150],
      [198, 150],
    ]);
    terminarTrazo(engine, [
      [200, 0],
      [200, 150],
      [185, 300],
    ]);
    const rama = engine.ramales.find((r) => r.pts[0][0] === 0)!;
    // La punta ajena NO se mueve: el tronco nuevo se desplaza para pasar por ella.
    expect(rama.pts[rama.pts.length - 1]).toEqual([198, 150]);
    const tronco =
      engine.ramales.find((r) => r.mergesFrom) ??
      engine.ramales.find((r) => r.id !== rama.id && r.pts.some((p) => Math.abs(p[1] - 300) < 1))!;
    // El quiebre se enderezó: el extremo de arriba queda sobre la recta del tramo de abajo.
    const ultimo = tronco.pts[tronco.pts.length - 1];
    expect(ultimo[0]).toBeCloseTo(198, 0);
    expect(ultimo[1]).toBeCloseTo(300, 0);
  });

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

describe('punta ajena junto al cuerpo: el trazo nuevo se desplaza, la ajena no se mueve', () => {
  it('a 2 px del cuerpo: la punta ajena queda donde estaba y el nuevo la roza y se parte', () => {
    const vertical = mkRamal(
      'RRCI1',
      'rci',
      [
        [150, 100],
        [150, 2],
      ],
      { piso: '1' },
    );
    const engine = makeEngine([vertical]);
    const alerts = capturarAlertas(engine);
    terminarTrazo(engine, [
      [0, 0],
      [300, 0],
    ]);

    expect(alerts).toEqual([]);
    // La punta ajena NO se movió en silencio...
    expect(vertical.pts).toEqual([
      [150, 100],
      [150, 2],
    ]);
    // ...pero el trazo nuevo sí se desplazó para pasar por ella: ganó el vértice ahí y
    // autoSplit lo partió (la tee se forma y se dibuja).
    expect(engine.ramales.length).toBe(3);
    expect(engine.ramales.some((r) => r.mergesFrom)).toBe(true);
    expect(engine.ramales.some((r) => r.pts.some((p) => p[0] === 150 && p[1] === 2))).toBe(true);
  });
});

describe('rechazo posterior: los ajustes de punta se DESHACEN', () => {
  it('trazo con ángulo inválido: se rechaza sin dejar ajustes en la geometría', () => {
    const vertical = mkRamal(
      'RRCI1',
      'rci',
      [
        [50, 100],
        [50, 2],
      ],
      { piso: '1' },
    );
    const engine = makeEngine([vertical]);
    const alerts = capturarAlertas(engine);
    // El segundo tramo gira 53° → rechazo por ángulo.
    terminarTrazo(engine, [
      [0, 0],
      [100, 0],
      [130, 40],
    ]);

    expect(alerts.some((a) => a.includes('Ángulo no recomendado'))).toBe(true);
    expect(engine.ramales).toHaveLength(1); // el trazo se retiró
    expect(vertical.pts).toEqual([
      [50, 100],
      [50, 2],
    ]);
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
