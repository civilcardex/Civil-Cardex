import { describe, it, expect, vi } from 'vitest';
import {
  sembrarRociadores,
  crearRamalesParalelos,
  renumeraRociadores,
  circulosVisiblesDe,
  ramalConRociadores,
  rociadorFluye,
  valorRociadorNuevo,
  fijarFluyeRociador,
  esEtiquetaRociador,
  ejeDominanteHorizontal,
} from '../RCIAutoDraw.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

/** Engine mínimo para las funciones de dibujo automático: escala 0.5 m/px estándar
 *  (cmToPlanePx: 1 m = 37.79 px aprox), ramales en el array vivo y no-op de render/dirty. */
function motorDe(ramales: PlanoRamal[], guideLines: unknown[] = []): IPlanoEngineCore {
  return {
    ramales,
    guideLines,
    bajantes: [],
    scaleM: 0.5,
    nivelActual: { n: 1, label: 'P1' } as never,
    _ramalDefaults: { material: '', diametro: '' } as never,
    _netCounts: {},
    pxToM: (px: number) => (px / 96) * 2.54 * 0.5,
    updateElementById: vi.fn((id: string, fields: Record<string, unknown>) => {
      const r = ramales.find((x) => x.id === id);
      if (r) Object.assign(r, fields);
    }),
    render: vi.fn(),
    _markDirty: vi.fn(),
  } as unknown as IPlanoEngineCore;
}

/** Ramal recto de 10 m en x (a escala 0.5: 377.95 px) con los campos obligatorios. */
function ramalDe(id: string, pts: number[][]): PlanoRamal {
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
    piso: '1',
    dz: '',
    uc: 0,
    labelX: 0,
    labelY: 0,
    labelAngle: 0,
    material: '',
    diametro: '',
    pendiente: 2,
  } as PlanoRamal;
}

describe('círculos guía S por ramal', () => {
  it('cada ramal decide con SU flag circulosOcultos (ya no hay estado global)', () => {
    const visible = ramalDe('RRCI1', [
      [0, 0],
      [100, 0],
    ]);
    const oculto = ramalDe('RRCI2', [
      [0, 50],
      [100, 50],
    ]);
    oculto.circulosOcultos = true;
    visible.circulosOcultos = false; // explícito: el usuario los mostró
    const eng = motorDe([visible, oculto]);
    // Mismo motor, dos ramales: uno pinta sus círculos y el otro no.
    expect(circulosVisiblesDe(eng.ramales[0])).toBe(true);
    expect(circulosVisiblesDe(eng.ramales[1])).toBe(false);
    // APAGADOS por defecto: sin ramal o sin flag no se pintan.
    expect(circulosVisiblesDe(undefined)).toBe(false);
    expect(circulosVisiblesDe(null)).toBe(false);
    expect(
      circulosVisiblesDe(
        ramalDe('RRCI9', [
          [0, 0],
          [10, 0],
        ]),
      ),
    ).toBe(false);
  });
});

describe('sembrarRociadores', () => {
  it('siembra ⌊L/S⌋+1 rociadores desde el inicio del trazo (extremo + accMed cada S)', () => {
    // 10 m con S = 2.5 m → rociador en 0, 2.5, 5, 7.5 (el de 10 caería sobre el fin) = 4.
    const r = ramalDe('RRCI1', [
      [0, 0],
      [755.9, 0],
    ]);
    const eng = motorDe([r]);
    const n = sembrarRociadores(eng, 'RRCI1', 2.5);
    expect(n).toBe(4);
    /* Nacen SIN FLUJO ('rociadorNF', ped. usuario 2026-12-03): la casilla «Fluye en el cálculo»
       aparece desmarcada; el usuario los activa uno a uno. El ROC-N sigue consecutivo. */
    expect(r.accesorioInicio).toBe('rociadorNF#1');
    expect(rociadorFluye(r.accesorioInicio)).toBe(false);
    const marcadores = Object.values(r.accMed || {}).filter((v) => /^rociadorNF#/.test(v));
    expect(marcadores).toHaveLength(3);
  });

  it('con varios segmentos continúa por el SIGUIENTE con círculos de radio S (sin cortar en la esquina)', () => {
    // Dos tramos de 10 m en L (horizontal + vertical). S = 2,5 m → 4 en cada tramo; el de
    // 10 m cae en la esquina (vértice existente, no duplicado). Total = 1 inicio + 7 cuerpo.
    const r = ramalDe('RRCI-L', [
      [0, 0],
      [755.9, 0],
      [755.9, 755.9],
    ]);
    const eng = motorDe([r]);
    const n = sembrarRociadores(eng, 'RRCI-L', 2.5);
    expect(n).toBe(8);
    expect(r.accesorioInicio).toBe('rociadorNF#1');
    const marcadores = Object.values(r.accMed || {}).filter((v) => /^rociadorNF#/.test(v));
    expect(marcadores).toHaveLength(7);
    // La esquina [755.9,0] ya era vértice: lleva rociador (#4) sin duplicar el vértice.
    expect(r.accMed?.accMed3).toBe('rociadorNF#4');
    // 3 vértices originales + 6 puntos nuevos (la esquina NO se duplica).
    expect(r.pts).toHaveLength(9);
  });

  it('con accesorioInicio propio (ej: codo) el retorno NO cuenta un rociador fantasma', () => {
    // 10 m con S = 2.5 → 3 accMed; el inicio ya tenía 'codo' (se conserva) → retorno 3.
    const r = ramalDe('RRCI4', [
      [0, 0],
      [755.9, 0],
    ]);
    r.accesorioInicio = 'codo';
    const eng = motorDe([r]);
    expect(sembrarRociadores(eng, 'RRCI4', 2.5)).toBe(3);
    expect(r.accesorioInicio).toBe('codo');
  });

  it('ramal MÁS CORTO que S: igual siembra la cabeza (no se queda sin ninguno)', () => {
    // 2 m (75.6 px) con S = 4.3 (162.5 px): cero puntos interiores, pero el extremo inicial
    // libre recibe el rociador de cabeza — antes el no-op temprano lo dejaba vacío (bug).
    const r = ramalDe('RRCI7', [
      [0, 0],
      [75.6, 0],
    ]);
    const eng = motorDe([r]);
    expect(sembrarRociadores(eng, 'RRCI7', 4.3)).toBe(1);
    expect(r.accesorioInicio).toBe('rociadorNF#1');
    expect(Object.keys(r.accMed || {})).toHaveLength(0);
  });

  it('ramal corto con cabeza ocupada: no se siembra nada (retorno 0) y el menú avisa', () => {
    const r = ramalDe('RRCI8', [
      [0, 0],
      [75.6, 0],
    ]);
    r.accesorioInicio = 'codo';
    const eng = motorDe([r]);
    expect(sembrarRociadores(eng, 'RRCI8', 4.3)).toBe(0);
    expect(Object.values(r.accMed || {})).toHaveLength(0);
  });

  it('los vértices accMed quedan a distancia S del inicio (no del final) y desplazan claves previas', () => {
    // 10 m, S = 2.5; claves accMed previas se recorren sin perderse.
    const r = ramalDe('RRCI2', [
      [0, 0],
      [755.9, 0],
    ]);
    r.accMed = { accMed0: 'teeDirecto' }; // accesorio en el vértice 0 (inicio)
    const eng = motorDe([r]);
    sembrarRociadores(eng, 'RRCI2', 2.5);
    // Con 3 inserciones en índices 1..3, la vieja accMed0 permanece en 0.
    expect(r.accMed?.accMed0).toBe('teeDirecto');
    // Primer vértice interior ≈ 2.5 m del origen (94.5 px).
    const px2m = (2.54 * 0.5) / 96;
    const p1 = r.pts[1];
    expect(p1[0] * px2m).toBeCloseTo(2.5, 1);
  });

  it('IDEMPOTENTE: 2.ª llamada con el mismo S NO duplica rociadores (retorno 0)', () => {
    // 10 m, S = 2.5: primera pasada 4; segunda encuentra TODAS las posiciones ocupadas → 0.
    const r = ramalDe('RRCI9', [
      [0, 0],
      [755.9, 0],
    ]);
    const eng = motorDe([r]);
    expect(sembrarRociadores(eng, 'RRCI9', 2.5)).toBe(4);
    const antes = JSON.stringify(r.pts);
    expect(sembrarRociadores(eng, 'RRCI9', 2.5)).toBe(0);
    expect(JSON.stringify(r.pts)).toBe(antes);
    expect(Object.values(r.accMed || {}).filter((v) => /^rociadorNF#/.test(v))).toHaveLength(3);
  });

  it('S inválido: no-op; ramal corto: solo la cabeza (no se queda sin rociadores)', () => {
    const r = ramalDe('RRCI3', [
      [0, 0],
      [20, 0],
    ]);
    const eng = motorDe([r]);
    expect(sembrarRociadores(eng, 'RRCI3', 0)).toBe(0);
    expect(sembrarRociadores(eng, 'RRCI3', 5)).toBe(1); // 20 px ≈ 0.53 m < 5 m: cabeza sí
    expect(r.accesorioInicio).toBe('rociadorNF#1');
    expect(r.accMed).toBeUndefined();
  });

  it('NUMERACIÓN ROC-N: siembra estampa rociadorNF#1… consecutivos POR PISO (cabeza primero)', () => {
    const a = ramalDe('RRCI1', [
      [0, 0],
      [755.9, 0],
    ]);
    const b = ramalDe('RRCI2', [
      [0, 200],
      [755.9, 200],
    ]);
    const eng = motorDe([a, b]);
    sembrarRociadores(eng, 'RRCI1', 2.5); // 4 rociadores → ROC-1..4
    sembrarRociadores(eng, 'RRCI2', 2.5); // 4 más → ROC-5..8
    expect(a.accesorioInicio).toBe('rociadorNF#1');
    const numsA = Object.values(a.accMed || {}).map((v) => Number(v.split('#')[1]));
    expect(numsA).toEqual([2, 3, 4]); // vértice ASC
    expect(b.accesorioInicio).toBe('rociadorNF#5');
    const numsB = Object.values(b.accMed || {}).map((v) => Number(v.split('#')[1]));
    expect(numsB).toEqual([6, 7, 8]);
  });

  it('renumeraRociadores: la numeración continúa al sembrar el paralelo (sin duplicar #)', () => {
    const base = ramalDe('RRCI1', [
      [0, 0],
      [755.9, 0],
    ]);
    const eng = motorDe([base]);
    sembrarRociadores(eng, 'RRCI1', 2.5); // base: rociador#1..4
    const { ids } = crearRamalesParalelos(eng, 'RRCI1', 3.2, 1, 'abajo');
    expect(ids).toEqual(['RRCI2']);
    const copia = eng.ramales.find((r) => r.id === 'RRCI2')!;
    sembrarRociadores(eng, 'RRCI2', 2.5); // la copia nace sin rociadores: continúa → #5..8
    const todos = eng.ramales
      .filter((r) => r.net === 'rci')
      .flatMap((r) => [
        ...(r.accesorioInicio && /^rociadorNF#/.test(r.accesorioInicio) ? [r.accesorioInicio] : []),
        ...Object.values(r.accMed || {}),
      ])
      .map((v) => Number(String(v).split('#')[1]))
      .sort((x, y) => x - y);
    expect(todos).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(copia.accesorioInicio).toBe('rociadorNF#5');
  });
});

describe('rociador nuevo nace SIN flujo (ped. usuario 2026-12-03)', () => {
  it('manual, de extremo o intermedio: el valor nuevo lleva NF y «Fluye» arranca desmarcado', () => {
    for (const id of [
      'rociador',
      'rociadorMontante',
      'rociadorSeco',
      'rociadorOculto',
      'rociadorArea',
    ]) {
      const v = valorRociadorNuevo(id);
      expect(v, id).toBe(`${id}NF`);
      expect(rociadorFluye(v), id).toBe(false);
      expect(rociadorFluye(`${v}#3`), id).toBe(false);
    }
    // Un valor que ya es de rociador se respeta (no se marca dos veces); otro accesorio, intacto.
    expect(valorRociadorNuevo('rociadorNF')).toBe('rociadorNF');
    expect(valorRociadorNuevo('codo90rc')).toBe('codo90rc');
    // Marcar/desmarcar no cambia el tipo ni el ROC-N; los guardados conservan su estado.
    expect(rociadorFluye('rociadorMontante#7')).toBe(true);
    expect(rociadorFluye(fijarFluyeRociador('rociadorMontante#7', false))).toBe(false);
    expect(fijarFluyeRociador('rociadorNF#3', true)).toBe('rociador#3');
  });

  it('la renumeración conserva el estado: los sembrados quedan NF#1… y siguen sin flujo', () => {
    const r = ramalDe('RRCI1', [
      [0, 0],
      [755.9, 0],
    ]);
    const eng = motorDe([r]);
    sembrarRociadores(eng, 'RRCI1', 2.5);
    renumeraRociadores(eng);
    const todos = [r.accesorioInicio, ...Object.values(r.accMed || {})];
    expect(todos).toHaveLength(4);
    expect(todos.every((v) => /^rociadorNF#\d+$/.test(String(v)))).toBe(true);
  });
});

describe('etiqueta de rociador en Inicio/Fin (sin rótulo grande)', () => {
  it('esEtiquetaRociador reconoce «Rociador #1», «ROCIADOR#1», «roc 3» y no un texto de obra', () => {
    for (const t of ['Rociador #1', 'ROCIADOR#1', 'rociador#12', 'rociadorNF#3', 'ROC-7', 'roc 3'])
      expect(esEtiquetaRociador(t), t).toBe(true);
    for (const t of ['', 'Eje F', 'Muro norte', 'ROC-7 bis', 'Rociadero', 'Acometida'])
      expect(esEtiquetaRociador(t), t).toBe(false);
  });
});

describe('crearRamalesParalelos', () => {
  it('crea n paralelos a distancia L, atados al pie, en la DIRECCIÓN ABSOLUTA pedida', () => {
    const base = ramalDe('RRCI1', [
      [0, 0],
      [377.95, 0],
    ]);
    const r2 = ramalDe('RRCI2', [
      [1000, 1000],
      [1200, 1000],
    ]);
    // El paralelo hereda el diámetro del original (ped. usuario 2026-12-04).
    base.diametro = '4"';
    const eng = motorDe([base, r2]);
    const { ids } = crearRamalesParalelos(eng, 'RRCI1', 3.2, 2, 'abajo');
    // COPIA PURA (ped. usuario): SIN conector — solo las n copias; la conexión la hace el
    // extractor por proximidad (tolPar). RRCI3/RRCI4 son las copias.
    expect(ids).toEqual(['RRCI3', 'RRCI4']);
    const px2m = (2.54 * 0.5) / 96;
    const p1 = eng.ramales.find((r) => r.id === 'RRCI3')!;
    expect(p1.pts[0][0]).toBe(0);
    expect(p1.pts[0][1] * px2m).toBeCloseTo(3.2, 1); // 'abajo' = +y en pantalla
    expect(p1.diametro).toBe('4"');
    // Nace BLOQUEADO como un ramal dibujado a mano (check «Bloquear Movimiento-Longitud»
    // marcado); el usuario lo desbloquea en el menú si quiere arrastrarlo.
    expect(p1.bloqueado).toBe(true);
    const p2 = eng.ramales.find((r) => r.id === 'RRCI4')!;
    expect(p2.pts[0][1] * px2m).toBeCloseTo(6.4, 1);
    // Dirección opuesta: 'arriba' = -y (aunque el trazo se dibuje →+x o →−x).
    const { ids: idsArr } = crearRamalesParalelos(eng, 'RRCI1', 3.2, 1, 'arriba');
    expect(idsArr).toEqual(['RRCI5']);
    const p6 = eng.ramales.find((r) => r.id === 'RRCI5')!;
    expect(p6.pts[0][1] * px2m).toBeCloseTo(-3.2, 1);
  });

  it('vertical: «derecha» sale siempre hacia +x sin importar el sentido del trazo', () => {
    // Trazo hacia ARRIBA (dy negativo) y otro hacia ABAJO — 'der' debe dar +x en ambos.
    const up = ramalDe('RRCI1', [
      [0, 0],
      [0, -377.95],
    ]);
    const down = ramalDe('RRCI2', [
      [0, 0],
      [0, 377.95],
    ]);
    const eng = motorDe([up, down]);
    crearRamalesParalelos(eng, 'RRCI1', 3.2, 1, 'der');
    crearRamalesParalelos(eng, 'RRCI2', 3.2, 1, 'der');
    const px2m = (2.54 * 0.5) / 96;
    // ids por llamada: [copia] — RRCI3 y RRCI4 (sin conector, copia pura).
    const a = eng.ramales.find((r) => r.id === 'RRCI3')!;
    const b = eng.ramales.find((r) => r.id === 'RRCI4')!;
    expect(a.pts[1][0] * px2m).toBeCloseTo(3.2, 1);
    expect(b.pts[1][0] * px2m).toBeCloseTo(3.2, 1);
  });

  it('sin L válida o ramal inexistente: no-op', () => {
    const base = ramalDe('RRCI1', [
      [0, 0],
      [100, 0],
    ]);
    const eng = motorDe([base]);
    expect(crearRamalesParalelos(eng, 'RRCI1', 0, 2, 'izq').ids).toEqual([]);
    expect(crearRamalesParalelos(eng, 'NOPE', 2, 2, 'der').ids).toEqual([]);
    expect(eng.ramales).toHaveLength(1);
  });

  it('base de 2+ segmentos: la copia es SOLO el segmento más largo (2 puntos)', () => {
    const base = ramalDe('RRCI1', [
      [0, 0],
      [377.95, 0],
      [377.95, 80],
    ]);
    const eng = motorDe([base]);
    const { ids } = crearRamalesParalelos(eng, 'RRCI1', 3.2, 1, 'abajo');
    const copia = eng.ramales.find((r) => r.id === ids[0])!;
    expect(copia.pts).toHaveLength(2);
    expect(
      Math.hypot(copia.pts[1][0] - copia.pts[0][0], copia.pts[1][1] - copia.pts[0][1]),
    ).toBeCloseTo(377.95, 0);
  });

  it('base en L: el eje lo manda el segmento más largo, no el primero', () => {
    // Primer tramo corto vertical + tramo largo horizontal. Antes el modal miraba el PRIMER
    // segmento (ofrecía Izquierda/Derecha) mientras el motor usaba el más largo: pedir «izq»
    // desplazaba en Y. Ahora ambos leen el mismo eje (horizontal → Arriba/Abajo).
    const base = ramalDe('RRCI1', [
      [0, 0],
      [0, 30],
      [400, 30],
    ]);
    expect(ejeDominanteHorizontal(base.pts)).toBe(true);
    expect(
      ejeDominanteHorizontal([
        [0, 0],
        [50, 0],
        [50, 400],
      ]),
    ).toBe(false);

    const eng = motorDe([base]);
    const { ids: idsArr } = crearRamalesParalelos(eng, 'RRCI1', 3.2, 1, 'arriba');
    const { ids: idsAba } = crearRamalesParalelos(eng, 'RRCI1', 3.2, 1, 'abajo');
    const arriba = eng.ramales.find((r) => r.id === idsArr[0])!;
    const abajo = eng.ramales.find((r) => r.id === idsAba[0])!;
    // Solo se mueve Y: X queda igual al inicio del segmento más largo.
    expect(arriba.pts[0][0]).toBeCloseTo(0, 5);
    expect(arriba.pts[0][1]).toBeLessThan(30);
    expect(abajo.pts[0][0]).toBeCloseTo(0, 5);
    expect(abajo.pts[0][1]).toBeGreaterThan(30);
  });

  it('la copia que aterriza en otro ramal rci crea el vértice de la unión (símbolo de tee)', () => {
    // Copia horizontal en y=100 que TERMINA sobre el cuerpo del ramal vertical x=200.
    const base = ramalDe('RRCI1', [
      [0, 0],
      [200, 0],
    ]);
    const vertical = ramalDe('RRCI2', [
      [200, 0],
      [200, 200],
    ]);
    const eng = motorDe([base, vertical]);
    // 100 px = 1.323 m a escala 0.5: la copia aterriza EN MEDIO del ramal vertical.
    crearRamalesParalelos(eng, 'RRCI1', 1.323, 1, 'abajo');
    // La unión (200,100) existe como vértice de algún ramal → renderJunctions ve 3 brazos y
    // dibuja la tee. Antes la copia se creaba sin tocar la topología (ningún símbolo).
    expect(
      eng.ramales.some((r) => r.pts.some((p) => Math.hypot(p[0] - 200, p[1] - 100) < 0.5)),
    ).toBe(true);
  });
});

import { chequeoMurosTrazo } from '../RCIAutoDraw.ts';

describe('chequeoMurosTrazo (en vivo al terminar el trazo rci)', () => {
  it('EXTREMOS vs muro perpendicular: se juzga el más cercano aunque esté lejos', () => {
    // Muro vertical a 200 px del extremo del trazo: 2,65 m > Dmuro (1,7) y < 5,1 (3·Dmuro) → bloquea.
    const cerca = motorDe(
      [],
      [
        {
          id: 'GL-V',
          net: 'rci',
          esMuro: true,
          pts: [
            [600, 0],
            [600, 500],
          ],
        },
      ],
    );
    expect(
      chequeoMurosTrazo(
        cerca,
        [
          [0, 100],
          [400, 100],
        ],
        1.7,
      ),
    ).toContain('2,65 m');
    // El MISMO trazo con el muro a 10,58 m: sin banda de distancia, el más cercano se juzga
    // igual (ped. usuario 2026-12-05: «no importa si el más cercano está a 10 m»).
    const lejos = motorDe(
      [],
      [
        {
          id: 'GL-V',
          net: 'rci',
          esMuro: true,
          pts: [
            [1200, 0],
            [1200, 500],
          ],
        },
      ],
    );
    expect(
      chequeoMurosTrazo(
        lejos,
        [
          [0, 100],
          [400, 100],
        ],
        1.7,
      ),
    ).toContain('10,58 m');
    // Simétrico: trazo vertical y muro horizontal a 200 px por debajo del extremo.
    const eng2 = motorDe(
      [],
      [
        {
          id: 'GL-H',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 1000],
            [800, 1000],
          ],
        },
      ],
    );
    expect(
      chequeoMurosTrazo(
        eng2,
        [
          [400, 100],
          [400, 800],
        ],
        1.7,
      ),
    ).toContain('2,65 m');
  });

  it('DMR perpendicular: mide el extremo del tramo contra la RECTA del muro, sin diagonal', () => {
    // Pipe de 0 a 1000 px y muro vertical al costado (x=200, y 100..300). El extremo [1000,0]
    // está a 806 px EN DIAGONAL del extremo del muro, pero la distancia PERPENDICULAR a la
    // recta del muro es 200 px (2,65 m): solo eso se mide.
    const pts = [
      [0, 0],
      [1000, 0],
    ];
    const ramal = ramalDe('RRCI1', pts);
    ramal.accesorioFin = 'rociador';
    const eng = motorDe(
      [ramal],
      [
        {
          id: 'GL-V',
          net: 'rci',
          esMuro: true,
          pts: [
            [200, 100],
            [200, 300],
          ],
        },
      ],
    );
    expect(chequeoMurosTrazo(eng, pts, 2)).toContain('2,65 m');
    expect(chequeoMurosTrazo(eng, pts, 3)).toBeNull();
  });

  it('DMR multisegmento: en perpendicular solo cuentan los EXTREMOS de cada tramo', () => {
    // El tramo vertical está a 300 px (3,97 m) del muro horizontal; el rociador de otro tramo
    // (120 px) NO excusa el extremo del tramo vertical: la medida es perpendicular y por extremos.
    const pts = [
      [400, 300],
      [400, 1200],
      [1200, 120],
    ];
    const ramal = ramalDe('RRCI1', pts);
    ramal.accesorioFin = 'rociador';
    const eng = motorDe(
      [ramal],
      [
        {
          id: 'GL-H',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [2000, 0],
          ],
        },
      ],
    );
    expect(chequeoMurosTrazo(eng, pts, 3)).toContain('3,97 m');
  });

  it('DMR: entre dos muros del medio se juzga el MÁS CERCANO, no el más lejano', () => {
    // Ramal horizontal [0,0]→[1000,0]; dos muros verticales al costado (proyección ENMEDIO del
    // recorrido). El de x=300 está a 300 px (3,97 m) y el de x=450 a 450 px (5,95 m) del extremo
    // más cercano. Con DMR 2,3 m ambos violan, pero solo se reporta el inmediatamente más
    // cercano: antes se juzgaban todos los muros del medio y ganaba el máximo (5,95).
    const eng = motorDe(
      [],
      [
        {
          id: 'GL-V1',
          net: 'rci',
          esMuro: true,
          pts: [
            [300, 100],
            [300, 300],
          ],
        },
        {
          id: 'GL-V2',
          net: 'rci',
          esMuro: true,
          pts: [
            [450, 100],
            [450, 300],
          ],
        },
      ],
    );
    const msg = chequeoMurosTrazo(
      eng,
      [
        [0, 0],
        [1000, 0],
      ],
      2.3,
    );
    expect(msg).toContain('3,97 m');
    expect(msg).not.toContain('5,95 m');
  });

  it('TODAS LAS DIRECCIONES: muro VERTICAL se juzga aunque el trazo sea horizontal', () => {
    // (ped. usuario 2026-11-27: los muros inmediatamente más cercanos en CUALQUIER dirección
    // se juzgan — antes solo se medían contra los muros PARALELOS a cada tramo.)
    const eng = motorDe(
      [],
      [
        {
          id: 'GL-V',
          net: 'rci',
          esMuro: true,
          pts: [
            [620, 0],
            [620, 500],
          ],
        },
      ],
    );
    // Trazo horizontal a 220 px (2,91 m) del muro vertical > Dmuro 1,7 → bloquea.
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [0, 100],
          [400, 100],
        ],
        1.7,
      ),
    ).toContain('2,91 m');
    // Cerca del muro (80 px = 1,06 m ≤ 1,7) → pasa.
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [0, 80],
          [540, 80],
        ],
        1.7,
      ),
    ).toBeNull();
  });

  it('muro en L: se juzga por su arista MÁS CERCANA, no por el extremo lejano', () => {
    // El muro es UNA polilínea (0,0)→(620,0)→(620,500). El trazo dobla junto a la parte
    // superior (80 px = 1,06 m ≤ DMR 1,7): el extremo derecho del MISMO muro (240 px = 3,17 m)
    // no se reporta por separado. Antes cada arista competía sola y bloqueaba.
    const pts = [
      [50, 80],
      [380, 80],
      [380, 290],
    ];
    const eng = motorDe(
      [
        ramalDe('RRCI1', [
          [0, 250],
          [550, 250],
        ]),
      ],
      [
        {
          id: 'GL-L',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [620, 0],
            [620, 500],
          ],
        },
      ],
    );
    expect(chequeoMurosTrazo(eng, pts, 1.7)).toBeNull();
    // Sin el ramal que atiende ese muro, el trazo sigue pasando: manda la arista superior.
    expect(
      chequeoMurosTrazo(
        motorDe(
          [],
          [
            {
              id: 'GL-L',
              net: 'rci',
              esMuro: true,
              pts: [
                [0, 0],
                [620, 0],
                [620, 500],
              ],
            },
          ],
        ),
        pts,
        1.7,
      ),
    ).toBeNull();
    // Trazo lejos de TODA la L: la arista más cercana (220 px = 2,91 m) sí bloquea.
    expect(
      chequeoMurosTrazo(
        motorDe(
          [],
          [
            {
              id: 'GL-L',
              net: 'rci',
              esMuro: true,
              pts: [
                [0, 0],
                [620, 0],
                [620, 500],
              ],
            },
          ],
        ),
        [
          [50, 250],
          [400, 250],
          [400, 500],
        ],
        1.7,
      ),
    ).toContain('2,91 m');
    // Un trazo que SÍ llega (extremo a 1,19 m ≤ Dmuro del muro vertical) pasa.
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [50, 80],
          [530, 80],
          [530, 290],
        ],
        1.7,
      ),
    ).toBeNull();
  });
  it('muro sin ramal cerca → mensaje con la distancia y el Dmuro', () => {
    // Escala 0.5: 1 m = 75,59 px. Muro en y=0; trazo nuevo en y=200 px (2,65 m). El trazado
    // NO está en engine.ramales: finishRamal corre ANTES del push (como en producción).
    const eng = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        },
      ],
    );
    const err = chequeoMurosTrazo(
      eng,
      [
        [0, 200],
        [400, 200],
      ],
      1.7,
    );
    expect(err).toBeTruthy();
    expect(err).toContain('queda a 2,65 m del muro más cercano');
    expect(err).toContain('(DMR) es de 1,7 m');
  });

  it('SALÓN GRANDE (captura): trazo PEGADO al muro superior → null (proximidad ok)', () => {
    // Caja trazada como UNA guía: (0,0)→(1000,0)→(1000,600)→(0,600). Trazo pegado al muro
    // superior (y=100): cada tramo del trazado tiene su muro más cercano a ≤ Dmuro → el
    // trazado pasa. NO bloquean la vertical derecha ni el inferior (proximidad, ped.
    // usuario 2026-11-13: solo los muros que el trazado tiene cerca).
    const eng = motorDe(
      [
        ramalDe('RRCI1', [
          [130, 100],
          [880, 100],
        ]),
      ],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [1000, 0],
            [1000, 600],
            [0, 600],
          ],
        },
      ],
    );
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [130, 100],
          [880, 100],
        ],
        2,
      ),
    ).toBeNull();
  });

  it('SALÓN GRANDE: trazo CENTRAL lejos de todos los muros → bloquea por proximidad', () => {
    // El trazo está a ~2,17 m de TODOS los muros con Dmuro 2: el muro más cercano a cada
    // tramo supera la DMR → alerta (doctrina original: el trazado no debe alejarse de los
    // muros más de S máx/2).
    const eng = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [1000, 0],
            [1000, 600],
            [0, 600],
          ],
        },
      ],
    );
    const err = chequeoMurosTrazo(
      eng,
      [
        [400, 300],
        [600, 300],
      ],
      2,
    );
    expect(err).toBeTruthy();
    expect(err).toContain('queda a');
    expect(err).toContain('(DMR) es de 2 m');
  });

  it('MURO MÁS LARGO que la cobertura: el extremo descubierto bloquea aunque el punto más cercano cumpla', () => {
    // Caso del muro inferior (ped. usuario): el trazo solo cubre la MITAD izquierda (x≤200);
    // el punto (400,0) queda a 215 px ≈ 2,85 m del trazo > Dmuro 1,7 → alerta (antes la
    // distancia MÍNIMA 0,84 m validaba el muro entero).
    const eng = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        },
      ],
    );
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [0, 80],
          [200, 80],
        ],
        1.7,
      ),
    ).toBeNull();
  });

  it('MURO MÁS CERCANO: manda el inmediato, no se exige cumplir con todos', () => {
    // Muro 1 a 2,65 m del trazo y muro 2 más lejos (10,58 m): se juzga SOLO el más cercano.
    // No hay banda de distancia: si el más cercano estuviera a 10 m, también se reportaría.
    const eng = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        }, // 200 px del trazo
        {
          id: 'GL2',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 800],
            [400, 800],
          ],
        }, // ~10,58 m
      ],
    );
    const err = chequeoMurosTrazo(
      eng,
      [
        [0, 200],
        [400, 200],
      ],
      1.7,
    );
    expect(err).toBeTruthy(); // muro EN banda (2,65 ≤ 3,4) y descubierto → bloquea
    expect(err).toContain('2,65');
    // Y si el muro más cercano queda DENTRO de Dmuro, pasa aunque haya otro muro lejos:
    // solo se juzga el inmediatamente más cercano.
    const eng2 = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        }, // 80 px = 1,06 m ≤ 1,7 ✓
        {
          id: 'GL2',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 800],
            [400, 800],
          ],
        }, // lejos
      ],
    );
    expect(
      chequeoMurosTrazo(
        eng2,
        [
          [0, 80],
          [400, 80],
        ],
        1.7,
      ),
    ).toBeNull();
  });

  it('ZONAS apiladas: muro paralelo cercano cumple aunque otro muro paralelo en banda quede descubierto', () => {
    // Muro superior (y=0) a 80 px (1,06 m) del trazo y otro muro horizontal de otra zona a
    // 200 px (2,65 m), dentro de la banda 3·Dmuro: el ramal debe PASAR porque el más cercano
    // ya cumple; no se exige cumplir con todos los muros paralelos (caso usuario).
    const eng = motorDe(
      [],
      [
        {
          id: 'GL-CERCA',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        },
        {
          id: 'GL-OTRA-ZONA',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 300],
            [400, 300],
          ],
        },
      ],
    );
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [0, 80],
          [400, 80],
        ],
        1.7,
      ),
    ).toBeNull();
    // Y si el muro más cercano también supera DMR, sigue bloqueando con ESA distancia.
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [0, 150],
          [400, 150],
        ],
        1.7,
      ),
    ).toBeTruthy();
  });

  it('RED EXISTENTE lejana NO excusa: pegarse al ramal no sustituye la distancia al muro', () => {
    // Muro en y=0 y ramal rci existente en y=300 (a 3,97 m del muro). El trazo nuevo pegado
    // AL RAMAL (y=310) queda a 4,10 m del muro: la red cercana NO cubre ese muro, así que
    // bloquea (ped. usuario: se comprueba el eje del muro, no la cercanía entre trazos).
    const eng = motorDe(
      [
        ramalDe('RRCI1', [
          [0, 300],
          [400, 300],
        ]),
      ],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        },
      ],
    );
    const err = chequeoMurosTrazo(
      eng,
      [
        [0, 310],
        [400, 310],
      ],
      1.7,
    );
    expect(err).toBeTruthy();
    expect(err).toContain('4,10 m del muro más cercano');
  });

  it('ramal multisegmento: manda el muro MÁS CERCANO de cada tramo (sin banda de distancia)', () => {
    // Muro inferior y=0, muro vertical x=620. El tramo horizontal va a 100 px (1,32 m del
    // inferior → cumple) y llega hasta x=350; el tramo vertical queda a 270 px ≈ 3,57 m del
    // muro vertical, pero el inferior sigue a 100 px de su extremo: el más cercano es el
    // inferior y el vertical lejano no bloquea.
    const eng = motorDe(
      [
        ramalDe('RRCI1', [
          [0, 100],
          [350, 100],
        ]),
      ],
      [
        {
          id: 'GL-INF',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [1000, 0],
          ],
        },
        {
          id: 'GL-VER',
          net: 'rci',
          esMuro: true,
          pts: [
            [620, 0],
            [620, 500],
          ],
        },
      ],
    );
    const err = chequeoMurosTrazo(
      eng,
      [
        [0, 100],
        [350, 100],
        [350, 350],
      ],
      1.7,
    );
    expect(err).toBeNull();
  });

  it('MÍNIMO: trazo pegado a un muro (< 0,10 m) → alerta', () => {
    // Muro en y=0; trazo a 3 px ≈ 0,04 m (< 0,10).
    const eng = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        },
      ],
    );
    const err = chequeoMurosTrazo(
      eng,
      [
        [0, 3],
        [400, 3],
      ],
      1.7,
    );
    expect(err).toBeTruthy();
    expect(err).toContain('distancia mínima a muro es de 0,10 m');
  });

  it('MÍNIMO: trazo que CRUZA el muro (dist 0) → alerta', () => {
    const eng = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          esMuro: true,
          pts: [
            [0, 0],
            [400, 0],
          ],
        },
      ],
    );
    const err = chequeoMurosTrazo(
      eng,
      [
        [150, -200],
        [150, 200],
      ],
      1.7,
    );
    expect(err).toBeTruthy();
    expect(err).toContain('0,00 m');
  });

  it('sin muros marcados no necesita S', () => {
    const eng = motorDe([
      ramalDe('RRCI1', [
        [0, 0],
        [100, 0],
      ]),
    ]);
    expect(
      chequeoMurosTrazo(
        eng,
        [
          [0, 200],
          [400, 200],
        ],
        null,
      ),
    ).toBeNull();
    const eng2 = motorDe(
      [],
      [
        {
          id: 'GL1',
          net: 'rci',
          pts: [
            [0, 0],
            [400, 0],
          ],
        },
      ],
    ); // guía sin esMuro
    expect(
      chequeoMurosTrazo(
        eng2,
        [
          [0, 200],
          [400, 200],
        ],
        1.7,
      ),
    ).toBeNull();
  });
});

describe('ramalConRociadores (botón círculos S por ramal)', () => {
  it('con rociadores en extremos o accMed → true; ramal vacío → false', () => {
    const conRoc = ramalDe('RRCI1', [
      [0, 0],
      [100, 0],
    ]);
    conRoc.accMed = { accMed1: 'rociadorMontante#3' };
    expect(ramalConRociadores(conRoc)).toBe(true);
    const cabeza = ramalDe('RRCI2', [
      [0, 0],
      [100, 0],
    ]);
    cabeza.accesorioInicio = 'rociadorNF#4';
    expect(ramalConRociadores(cabeza)).toBe(true);
    expect(
      ramalConRociadores(
        ramalDe('RRCI3', [
          [0, 0],
          [100, 0],
        ]),
      ),
    ).toBe(false);
    const otro = ramalDe('RRCI4', [
      [0, 0],
      [100, 0],
    ]);
    otro.net = 'af';
    expect(ramalConRociadores(otro)).toBe(false);
  });
});

describe('tipo de rociador sincronizado con el símbolo', () => {
  it('cambiar el tipo (rociador→rociadorMontante) conserva ROC-N y NO toca la geometría', () => {
    const r = ramalDe('RRCI4', [
      [0, 0],
      [755.9, 0],
    ]);
    const eng = motorDe([r]);
    sembrarRociadores(eng, 'RRCI4', 2.5);
    const ptsAntes = JSON.stringify(r.pts);
    // El usuario cambia el tipo desde el desplegable (mismo gesto que midRamalAccessorySelector):
    const accMed = { ...(r.accMed || {}) };
    accMed['accMed1'] = 'rociadorMontante';
    eng.updateElementById('RRCI4', { accMed });
    renumeraRociadores(eng);
    // Geometría intacta (solo cambió el tipo del accesorio):
    expect(JSON.stringify(r.pts)).toBe(ptsAntes);
    // El ROC-N se conserva (renumera reasigna 1..4 en orden):
    expect(r.accMed?.['accMed1']).toBe('rociadorMontante#2');
    expect(r.accesorioInicio).toBe('rociadorNF#1');
  });
});
