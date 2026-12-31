// @vitest-environment jsdom
/**
 * Ramal entre gabinete y montante RCI (ped. usuario 2026-12-30):
 * 1) al dibujar en RCI un punto anclado en un bajante (montante/gabinete), el ramal TERMINA ahí
 *    (el montante es el otro extremo; no continúa el trazo con un codo de 90°);
 * 2) no se estampa ni se dibuja codo de 90° cuando dos ramales se encuentran en un bajante/montante,
 *    incluso si el extremo quedó ligeramente fuera del centro exacto o si los datos viejos traen un
 *    codo persistido;
 * 3) el ramal del gabinete sin rociadores no se traga el tronco ni la derivación en la extracción;
 *    uno CON rociadores sí cuenta sus rociadores.
 */
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { handleLineDown, finishRamal } from '../PlanoEngineDrawing.ts';
import { planCodoCornerAt } from '../renderers/drawRamalPath.ts';
import { drawCornerCodoArc } from '../renderers/cornerElbowArc.ts';
import { makeStubEngine } from './engineTestKit.ts';
import { installCanvasGlobals } from './canvasFixture.ts';
import { mkRamal } from './ramalFixtures.ts';
import PlanoEngineCtor from '../PlanoEngine.ts';
import type { PlanoBajante, PlanoRamal } from '../PlanoState.ts';
import { extraerRedDePiso } from '../../../utils/rci/extractNetwork/pipeline.ts';
import { compute, clasificar } from '../../rci/index.ts';
import { ejemploVerificacion } from '../../rci/example.ts';
import { docP1, ramalRci } from '../../../utils/rci/__tests__/extractTestHelpers.ts';
import type { DrawingData } from '../../../utils/drawingSyncTypes.ts';

beforeAll(installCanvasGlobals);

const gab = (x: number, y: number): PlanoBajante =>
  ({
    id: 'GAB1',
    code: 'GAB1',
    net: 'rci',
    tipo: 'gabinete',
    x,
    y,
    piso: 'P1',
    recibeDeIds: [],
    alimentaIds: [],
  }) as unknown as PlanoBajante;

const mont = (x: number, y: number): PlanoBajante =>
  ({
    id: 'MRCI1_rci',
    code: 'MRCI1',
    net: 'rci',
    tipo: 'montante',
    x,
    y,
    direccion: 'sube',
    piso: 'P1',
    recibeDeIds: [],
    alimentaIds: [],
  }) as unknown as PlanoBajante;

const makeStub = (ramales: PlanoRamal[], bajantes: PlanoBajante[]) =>
  makeStubEngine(ramales, {
    activeNet: 'rci',
    conversores: true,
    snapToExisting: true,
    bajantes,
    extra: {
      snapMode: true,
      // 1 mm real → 0,1 px de plano (glifo del gabinete 60×33 y radio del montante 1,2).
      realMmToCanvasPx: (mm: number) => mm / 10,
      snapAngle: (_x: number, _y: number, px: number, py: number) => ({ x: px, y: py }),
      _snapToSegment: () => null,
      _ventFirstSegDir: null,
      _netCounts: { rci: { ramal: 1, tributario: 0 } },
      nivelActual: { label: 'P1', n: 1, npt: 0 },
      _ramalDefaults: { material: 'Acero SCH 40', diametro: '6"', pendiente: 0 },
      _emitSelect: () => {},
      _emitStatus: () => {},
      render: () => {},
      _markDirty: () => {},
      selId: null,
      tipoTramo: 'ramal',
      padreTributario: null,
      crossFloorGhosts: [],
      _hiddenNets: new Set(),
      triggerAlert: () => {},
      _renumberRamales: () => {},
      _renumberBajantes: () => {},
      _renumberMontantes: () => {},
      _renumberAreas: () => {},
    } as never,
  });

const ramalBase = {
  net: 'rci',
  tipo: 'ramal',
  totalL: 2,
  material: 'Acero SCH 40',
  diametro: '6"',
  pendiente: 0,
  accMed: {},
  piso: '1',
};

/* ---------- Motor real con canvas que registra operaciones de dibujo ---------- */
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

/* Escala 0,5 y zoom 1: el glifo del gabinete mide ~45,35 px de ancho y el círculo del montante
 * ~2,27 px de radio. Gabinete y montante quedan a ~1,28 m. */
const GAB_R = [200, 300];
const MONT_R = [297, 300];

function makeRealEngine(ramales: unknown[]) {
  const ops: Op[] = [];
  const canv = makeRecordingCanvas(ops);
  const cw = { addEventListener: () => {}, removeEventListener: () => {}, style: {} };
  const eng = new PlanoEngineCtor(cw as never, null, canv);
  (eng as unknown as { _onAlertCb: (t: string, m: string) => void })._onAlertCb = () => {};
  eng.loadWork(
    JSON.stringify({
      v: 7,
      scaleM: 0.5,
      definedScaleM: 0.5,
      ramales,
      bajantes: [
        {
          id: 'GAB1',
          code: 'GAB1',
          net: 'rci',
          tipo: 'gabinete',
          x: GAB_R[0],
          y: GAB_R[1],
          pisoBase: 'P1',
          recibeDeIds: [],
          alimentaIds: [],
        },
        {
          id: 'MRCI1_rci',
          code: 'MRCI1',
          net: 'rci',
          tipo: 'montante',
          x: MONT_R[0],
          y: MONT_R[1],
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
  (eng as unknown as { _ramalDefaults: unknown })._ramalDefaults = {
    material: 'Acero SCH 40',
    diametro: '6"',
    pendiente: 0,
    requiereMaterial: false,
  };
  eng.activeNet = 'rci';
  eng.tool = 'line';
  return { eng, ops };
}

/** Arcos con `stroke` (símbolo de codo, no los puntos de selección que llevan `fill`) cerca de
 *  un punto de plano. */
function arcosStrokedCerca(
  ops: Op[],
  eng: InstanceType<typeof PlanoEngineCtor>,
  pt: number[],
  radio: number,
): Array<{ x: number; y: number; r: number; col: unknown }> {
  const c = eng.toCvs(pt[0], pt[1]);
  const estado: Record<string, unknown> = { strokeStyle: '#000' };
  const out: Array<{ x: number; y: number; r: number; col: unknown }> = [];
  let pendiente: { x: number; y: number; r: number; col: unknown } | null = null;
  for (const op of ops) {
    if (op.fn.startsWith('set:')) {
      estado[op.fn.slice(4)] = op.args[0];
      continue;
    }
    if (op.fn === 'arc') {
      pendiente = {
        x: op.args[0] as number,
        y: op.args[1] as number,
        r: op.args[2] as number,
        col: estado.strokeStyle,
      };
    } else if (op.fn === 'stroke' && pendiente) {
      if (Math.hypot(pendiente.x - c.x, pendiente.y - c.y) <= radio) out.push(pendiente);
      pendiente = null;
    } else if (op.fn === 'fill') {
      pendiente = null;
    }
  }
  return out;
}

const tieneCodo90 = (eng: InstanceType<typeof PlanoEngineCtor>): boolean =>
  eng.ramales.some(
    (r) =>
      r.accesorioInicio === 'codo90rc' ||
      r.accesorioFin === 'codo90rc' ||
      Object.values(r.accMed || {}).includes('codo90rc'),
  );

describe('ramal gabinete ↔ montante RCI', () => {
  it('al dibujar gabinete → montante, el ramal TERMINA en el montante (auto-fin, 2 puntos)', () => {
    const eng = makeStub([], [gab(400, 300), mont(500, 300)]);
    handleLineDown(eng, 400, 300); // inicia en el gabinete
    expect(eng.activeRamal?.pts).toEqual([[400, 300]]);
    handleLineDown(eng, 500, 300); // cae en el montante → ancla y termina
    expect(eng.activeRamal).toBeNull();
    expect(eng.ramales).toHaveLength(1);
    const r = eng.ramales[0];
    expect(r.pts).toEqual([
      [400, 300],
      [500, 300],
    ]);
    expect(r.ini).toBe('GAB1');
    expect(r.fin).toBe('MRCI1');
    /* Sin codo estampado en el montante. */
    expect(r.accesorioFin).not.toBe('codo90rc');
    expect(r.accesorioInicio).not.toBe('codo90rc');
  });

  it('dos ramales que se encuentran en el montante NO reciben codo90rc ni esquina de codo', () => {
    const vertical = mkRamal(
      'RRCI5',
      'rci',
      [
        [500, 500],
        [500, 300],
      ],
      {
        net: 'rci',
        piso: 'P1',
      },
    );
    const eng = makeStub([vertical], [gab(400, 300), mont(500, 300)]);
    handleLineDown(eng, 400, 300);
    handleLineDown(eng, 500, 300);
    finishRamal(eng);
    for (const r of eng.ramales) {
      expect(r.accesorioFin).not.toBe('codo90rc');
      expect(r.accesorioInicio).not.toBe('codo90rc');
      expect(Object.values(r.accMed || {})).not.toContain('codo90rc');
    }
    expect(planCodoCornerAt(eng, [500, 300], false)).toBeNull();
    expect(planCodoCornerAt(eng, [500, 300], true)).toBeNull();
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
      fillText: vi.fn(),
      strokeStyle: '',
      fillStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'round',
    } as unknown as CanvasRenderingContext2D;
    expect(drawCornerCodoArc(ctx, eng, [500, 300], { x: -1, y: 0 }, false, 'rci')).toBe(false);
    expect(arc).not.toHaveBeenCalled();
  });

  it('motor real: dibujar gabinete → montante y luego montante → abajo deja 2 ramales sin codo ni arco', () => {
    const { eng, ops } = makeRealEngine([]);
    handleLineDown(eng, GAB_R[0], GAB_R[1]);
    handleLineDown(eng, MONT_R[0], MONT_R[1]);
    expect(eng.activeRamal).toBeNull();
    expect(eng.ramales).toHaveLength(1);

    // Segundo trazo: nace en el montante y baja; al terminar no se fusiona con el anterior.
    handleLineDown(eng, MONT_R[0], MONT_R[1]);
    expect(eng.activeRamal?.pts).toEqual([[MONT_R[0], MONT_R[1]]]);
    handleLineDown(eng, MONT_R[0], 500);
    finishRamal(eng);
    expect(eng.ramales).toHaveLength(2);
    expect(tieneCodo90(eng)).toBe(false);
    expect(eng.ramales.map((r) => r.pts)).toEqual([
      [
        [GAB_R[0], GAB_R[1]],
        [MONT_R[0], MONT_R[1]],
      ],
      [
        [MONT_R[0], MONT_R[1]],
        [MONT_R[0], 500],
      ],
    ]);
    ops.length = 0;
    eng.render();
    expect(arcosStrokedCerca(ops, eng, MONT_R, 40)).toEqual([]);
  });

  it('motor real: datos viejos con codo90rc persistido en el montante se limpian al abrir y no dibujan arco', () => {
    const { eng, ops } = makeRealEngine([
      {
        ...ramalBase,
        id: 'RRCI6',
        label: 'RRCI6',
        pts: [
          [MONT_R[0], MONT_R[1]],
          [GAB_R[0], GAB_R[1]],
        ],
        accesorioInicio: 'codo90rc',
        ini: 'C90C',
      },
      {
        ...ramalBase,
        id: 'RRCI5',
        label: 'RRCI5',
        pts: [
          [MONT_R[0], MONT_R[1]],
          [MONT_R[0], 500],
        ],
        accesorioInicio: 'codo90rc',
        ini: 'C90C',
      },
    ]);
    expect(tieneCodo90(eng)).toBe(false);
    expect(eng.ramales.map((r) => r.ini)).toEqual(['MRCI1', 'MRCI1']);
    expect(eng.ramales).toHaveLength(2);
    ops.length = 0;
    eng.render();
    expect(arcosStrokedCerca(ops, eng, MONT_R, 40)).toEqual([]);
  });

  it('motor real: extremos a 2 unidades de plano del centro del montante (dentro del glifo) no fusionan ni dibujan arco', () => {
    const { eng, ops } = makeRealEngine([
      {
        ...ramalBase,
        id: 'RRCI6',
        label: 'RRCI6',
        pts: [
          [MONT_R[0] + 2, MONT_R[1]],
          [GAB_R[0], GAB_R[1]],
        ],
      },
      {
        ...ramalBase,
        id: 'RRCI5',
        label: 'RRCI5',
        pts: [
          [MONT_R[0] + 2, MONT_R[1]],
          [MONT_R[0], 500],
        ],
      },
    ]);
    expect(eng.ramales).toHaveLength(2);
    expect(tieneCodo90(eng)).toBe(false);
    ops.length = 0;
    eng.render();
    expect(arcosStrokedCerca(ops, eng, MONT_R, 40)).toEqual([]);
  });

  it('extracción en la orientación de la captura: gabinete horizontal + red vertical al montante', () => {
    const doc: DrawingData = {
      ramales: [
        ramalRci(
          'gab',
          [
            [4, 0],
            [10, 0],
          ],
          6,
          0,
        ),
        /* Misma geometría que R1 del ejemplo (5 rociadores a 4,44 m), rotada: llega al montante [10,0]. */
        ramalRci(
          'r1',
          [
            [10, -22.2],
            [10, -17.76],
            [10, -13.32],
            [10, -8.88],
            [10, -4.44],
            [10, 0],
          ],
          22.2,
          5,
        ),
      ],
      bajantes: [
        {
          id: 'MRCI1_rci',
          code: 'MRCI1',
          net: 'rci',
          tipo: 'montante',
          x: 10,
          y: 0,
          direccion: 'sube',
        },
        { id: 'GAB1', code: 'GAB1', net: 'rci', tipo: 'gabinete', x: 4, y: 0 },
      ],
    };
    const res = extraerRedDePiso({ planId: 'p1', label: 'P1', doc }, 5.3, []);
    expect(res.red).toBeTruthy();
    expect(res.red!.raiz).toBe('A');
    expect(res.red!.ramales.map((r) => r.id)).toEqual(['p1|r1']);
    expect(res.red!.tramos).toEqual([]);
    const st = ejemploVerificacion();
    st.redes = { A: res.red! };
    const R = compute(st, clasificar(st));
    const t = R.edif.typ[Object.keys(R.edif.typ)[0]];
    expect(t?.rd?.errs).toEqual([]);
    expect(t?.Q).toBeGreaterThan(0);
  });

  it('extracción: el ramal del gabinete (aunque sea el más largo) no se traga el tronco ni la derivación', () => {
    const doc = docP1() as DrawingData;
    const gabRamal = ramalRci(
      'gab',
      [
        [5.79, 3],
        [5.79, 0],
      ],
      3,
      0,
    );
    const gabEl = { id: 'GAB1', code: 'GAB1', net: 'rci', tipo: 'gabinete', x: 5.79, y: 3 };
    doc.bajantes = [...(doc.bajantes || []), gabEl as never];
    doc.ramales = [...(doc.ramales || []), gabRamal];

    const res = extraerRedDePiso({ planId: 'p1', label: 'P1', doc }, 5.3, []);
    expect(res.red).toBeTruthy();
    expect(res.red!.raiz).toBe('C');
    expect(res.red!.tramos.map((t) => `${t.nombre}:${t.de}->${t.a}`)).toEqual([
      'T1:A->B',
      'T2:B->C',
    ]);
    /* El ramal del gabinete no aparece ni como ramal ni como tramo de rociadores. */
    expect(res.red!.ramales.some((r) => String(r.id).endsWith('|gab'))).toBe(false);
    expect(res.red!.tramos.some((t) => String(t.id).endsWith('|gab'))).toBe(false);
    /* Y el cálculo cierra igual que la línea base (mismo Q y P de la tipología). */
    const stBase = ejemploVerificacion();
    stBase.redes = { A: res.red! };
    const R = compute(stBase, clasificar(stBase));
    const t = R.edif.typ[Object.keys(R.edif.typ)[0]];
    expect(t?.rd?.errs).toEqual([]);
    expect(t?.Q).toBeGreaterThan(0);
    expect(t?.P).toBeGreaterThan(0);
  });

  it('extracción: un ramal CON rociadores que termina en el gabinete conserva sus rociadores', () => {
    const doc = docP1() as DrawingData;
    doc.bajantes = [
      ...(doc.bajantes || []),
      { id: 'GAB1', code: 'GAB1', net: 'rci', tipo: 'gabinete', x: 5.79, y: 3 },
    ];
    doc.ramales = [
      ...(doc.ramales || []),
      {
        id: 'gab',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [5.79, 0],
          [5.79, 1.2],
          [5.79, 2.4],
          [5.79, 3],
        ],
        totalL: 3,
        accMed: { accMed1: 'rociador', accMed2: 'rociador' },
      },
    ];
    const res = extraerRedDePiso({ planId: 'p1', label: 'P1', doc }, 5.3, []);
    const rGab = res.red?.ramales.find((r) => String(r.id).endsWith('|gab'));
    expect(rGab?.dib).toBe(2);
  });
});
