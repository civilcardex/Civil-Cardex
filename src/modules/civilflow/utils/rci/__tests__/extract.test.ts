/**
 * Tests del extractor RCI: la planta sintética imita la del ejemplo de verificación del motor
 * (3 ramales con 5/5/6 rociadores, T1 entre nudos, T2 hacia el montante, techo 5.30 y altDeriv
 * 2.50 → bajada 2.80) y ejercita la HU: orden por NPT, orden de dibujo remoto primero, ids
 * estables, nudos A…derivación, merge por id (nunca por nombre) y huérfanos sin borrarse.
 */
import { describe, expect, it } from 'vitest';
import {} from '../../../lib/rci/index.ts';
import { ejemploVerificacion } from '../../../lib/rci/example.ts';
import type { PisoRow } from '../../../lib/rci/types.ts';
import type { DrawingData, RawElement } from '../../drawingSyncTypes.ts';
import { extraerGris, mezclarOverrides, RCI_FORMAT_VERSION } from '../extract.ts';
import type { PisoRciFuente } from '../extract.ts';
import { extraerRedDePiso } from '../extractNetwork/pipeline.ts';

/** Un trazo rci con `n` rociadores dibujados en sus primeros n vértices. */
function ramalRci(
  id: string,
  pts: number[][],
  totalL: number,
  rociadores: number,
  extra: Partial<RawElement> = {},
): RawElement {
  const accMed: Record<string, string> = {};
  for (let i = 0; i < rociadores; i++) accMed[`accMed${i}`] = 'rociador';
  return { id, net: 'rci', tipo: 'ramal', pts, totalL, accMed, ...extra };
}

/** El montante rci de la planta, en el pie de la bajada (default: sin altDeriv — manda el 2.5). */
function montanteRci(extra: Partial<RawElement> = {}): RawElement {
  return { id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 5.79, y: 0, ...extra };
}

/** Planta del ejemplo: T1 (A→B, 3.87 m) + T2 (B→montante, 1.92 m de planta), R2 colineal en A
 *  (18.67 m, 5 rociadores), R1 perpendicular en A (22.20 m, 5), R3 perpendicular en B (26.07, 6). */
function docP1(): DrawingData {
  return {
    ramales: [
      {
        id: 't1',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [0, 0],
          [3.87, 0],
        ],
        totalL: 3.87,
      },
      {
        id: 't2',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [3.87, 0],
          [5.79, 0],
        ],
        totalL: 1.92,
      },
      ramalRci(
        'r2',
        [
          [-18.67, 0],
          [-14.936, 0],
          [-11.202, 0],
          [-7.468, 0],
          [-3.734, 0],
          [0, 0],
        ],
        18.67,
        5,
      ),
      ramalRci(
        'r1',
        [
          [0, -22.2],
          [0, -17.76],
          [0, -13.32],
          [0, -8.88],
          [0, -4.44],
          [0, 0],
        ],
        22.2,
        5,
      ),
      ramalRci(
        'r3',
        [
          [3.87, -26.07],
          [3.87, -21.725],
          [3.87, -17.38],
          [3.87, -13.035],
          [3.87, -8.69],
          [3.87, -4.345],
          [3.87, 0],
        ],
        26.07,
        6,
      ),
    ],
    bajantes: [montanteRci()],
  };
}

/** Los 3 pisos del ejemplo (P1 0.00 / P2 6.10 / P3 12.20); solo P1 tiene trazos. */
function pisosEjemplo(doc: DrawingData | null = docP1()): PisoRciFuente[] {
  return [
    { planId: 'p3', label: 'P3', npt: 12.2, doc: null },
    { planId: 'p1', label: 'P1', npt: 0, doc },
    { planId: 'p2', label: 'P2', npt: 6.1, doc: null },
  ];
}

/** Planta con CONECTOR manual (doctrina HTML: «trace los tramos de nudo a nudo»): tronco con
 *  2 ramales (A y B) + trazo sin rociadores que une los extremos remotos de ambos → fila T.
 *  `conHuérfano` añade un trazo suelto que NO toca la red (sigue avisando). */
function docConector(conector: number[][] | null, huérfano: number[][] | null = null): DrawingData {
  const ramales: RawElement[] = [
    {
      id: 't1',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [5.79, 0],
      ],
      totalL: 5.79,
    },
    ramalRci(
      'r1',
      [
        [0, -10],
        [0, 0],
      ],
      10,
      2,
    ),
    ramalRci(
      'r2',
      [
        [3.87, -10],
        [3.87, 0],
      ],
      10,
      2,
    ),
  ];
  if (conector)
    ramales.push({
      id: 'c1',
      net: 'rci',
      tipo: 'ramal',
      pts: conector,
      totalL: 3.87,
    });
  if (huérfano)
    ramales.push({
      id: 'h1',
      net: 'rci',
      tipo: 'ramal',
      pts: huérfano,
      totalL: 2.13,
    });
  return { ramales, bajantes: [montanteRci()] };
}

describe('extraerGris — tramos entre nudos trazados a mano (conectores sin rociadores)', () => {
  const { estado, avisos } = extraerGris(
    pisosEjemplo(
      docConector(
        [
          [0, -10],
          [3.87, -10],
        ],
        [
          [3.87, -26],
          [6, -26],
        ],
      ),
    ),
  );
  const red = estado.redes['p1'];

  it('el conector que une los extremos remotos de R1 y R2 se exporta como fila T entre sus nudos', () => {
    /* Tronco: T1 (A→B) y T2 (B→C derivación, con bajada). Conector: T3 (A→B). El huérfano
     * NO va a Tramos (no está entre dos nudos definidos): sale en Ramales del piso. */
    expect(red.tramos.map((t) => t.nombre)).toEqual(['T1', 'T2', 'T3']);
    expect(red.tramos[2]).toMatchObject({ de: 'A', a: 'B', id: 'p1|c1' });
    expect(Number(red.tramos[2].L)).toBeCloseTo(3.87, 6);
    expect(Number(red.tramos[2].desgPlanta)).toBeCloseTo(3.87, 6);
    expect(red.ramales.find((r) => r.id === 'p1|h1')).toBeTruthy();
  });

  it('el conector NO dispara el aviso de tramo sin rociadores fuera de la ruta', () => {
    const solo = extraerGris(
      pisosEjemplo(
        docConector([
          [0, -10],
          [3.87, -10],
        ]),
      ),
    );
    expect(solo.avisos.map((a) => a.msg).join('\n')).not.toContain('sin rociadores no conectan');
  });

  it('el trazo suelto sale en Ramales del piso (no está entre dos nudos definidos) y sin aviso', () => {
    expect(avisos.map((a) => a.msg).join('\n')).not.toContain('sin rociadores no conectan');
    /* Tramos del piso = solo entre dos nudos definidos: el suelto (de/a vacíos) va a Ramales. */
    expect(red.tramos.find((t) => t.id === 'p1|h1')).toBeUndefined();
    const suelto = red.ramales.find((r) => r.id === 'p1|h1');
    expect(suelto).toBeTruthy();
    expect(suelto!.con).toBe('');
    expect(Number(suelto!.Lr)).toBeCloseTo(2.13, 6);
  });

  it('GAB dibujado NO llena la salida del piso: ninguna info de gabinetes sale del dibujo', () => {
    const doc = docP1();
    (doc.bajantes as unknown[]).push({
      id: 'g1',
      net: 'rci',
      tipo: 'gabinete',
      code: 'GAB1',
      x: 0,
      y: 0,
    });
    const { estado } = extraerGris(pisosEjemplo(doc));
    const filaP1 = estado.pisos.rows.find(
      (r) => String((r as { planId?: unknown }).planId) === 'p1',
    );
    expect(filaP1?.salida).toBe('Ninguna');
    expect(estado.gabinetes).toBeUndefined();
  });

  it('RRCI4 pasado de largo cruza el tronco RRCI9: conecta en el cruce (sin aviso de suelto)', () => {
    /* Escala real de plano: 100 px/m. RRCI9 es el tronco vertical (sin rociadores);
     * RRCI4 llega horizontal y su punta SOBREPASA el cuerpo 15 px (0,15 m) a la derecha. */
    const doc: DrawingData = {
      ramales: [
        {
          id: 'RRCI9',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [140, -100],
            [140, 100],
          ],
          totalL: 2,
        },
        ramalRci(
          'SUP',
          [
            [-100, -80],
            [140, -80],
          ],
          2.4,
          2,
        ),
        ramalRci(
          'INF',
          [
            [-100, 80],
            [140, 80],
          ],
          2.4,
          2,
        ),
        ramalRci(
          'RRCI4',
          [
            [-300, 0],
            [-100, 0],
            [0, 0],
            [155, 0],
          ],
          4.55,
          3,
        ),
      ],
      bajantes: [
        { id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 140, y: -105 } as never,
      ],
      scaleM: 0.378,
    } as DrawingData;
    const { estado, avisos } = extraerGris(pisosEjemplo(doc));
    const fila = estado.redes['p1'].ramales.find((r) => r.id === 'p1|RRCI4');
    expect(fila).toBeTruthy();
    expect(String(fila!.con || '').trim()).not.toBe('');
    expect(avisos.map((a) => a.msg).join('\n')).not.toContain('no tocan la red');
  });

  it('todo suelto: nada va a Tramos (ninguna pieza está entre dos nudos definidos); todo sale en Ramales', () => {
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [5.79, 0],
          ],
          totalL: 5.79,
        },
        ramalRci(
          'suelto',
          [
            [-50, -10],
            [-40, -10],
            [-40, 0],
          ],
          20,
          2,
        ),
        {
          id: 'h1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [30, -20],
            [40, -20],
          ],
          totalL: 10,
        },
      ],
      bajantes: [montanteRci()],
    };
    const { estado, avisos } = extraerGris(pisosEjemplo(doc));
    const r2 = estado.redes['p1'];
    /* Sin ningún nudo intermedio definido, ninguna fila es Tramo: el tronco entero, el
     * ramal suelto y el huérfano salen como filas R en Ramales del piso. */
    expect(r2.tramos).toEqual([]);
    const porId = (id: string) => r2.ramales.find((r) => r.id === id)!;
    expect(porId('p1|t1')).toBeTruthy();
    expect(Number(porId('p1|t1').Lr)).toBeCloseTo(8.59, 6); // planta 5.79 + bajada 2.80 (llegada)
    expect(porId('p1|suelto').con).toBe('');
    expect(Number(porId('p1|suelto').Lr)).toBeCloseTo(20, 6);
    expect(porId('p1|h1')).toBeTruthy();
    expect(avisos.map((a) => a.msg).join('\n')).toContain('no tocan la red');
  });

  it('contactos con hueco de dibujo (5 px de plano): ramal y conector sí conectan', () => {
    /* Coordenadas en px de plano (×100 los metros): el ramal termina 5 px ANTES del tronco
     * y el conector apoya a 5 px de tronco y ramal. Con tolerancias de 0,5-2 px quedaban
     * cortados («no conectan») pese a tocarse visualmente; con 0,10 m del trazo conectan. */
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [579, 0],
          ],
          totalL: 5.79,
        },
        ramalRci(
          'r5',
          [
            [0, 5],
            [0, -1000],
          ],
          10.05,
          2,
        ),
        {
          id: 'c1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 5],
            [387, 5],
          ],
          totalL: 3.87,
        },
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 579, y: 0 }],
    };
    const { estado, avisos } = extraerGris(pisosEjemplo(doc));
    const r2 = estado.redes['p1'];
    const ramo = r2.ramales.find((r) => r.id === 'p1|r5');
    expect(ramo?.con).toBeTruthy();
    /* El conector entra en la CADENA del tronco (toca a 5 px de su pieza): una sola pieza
     * T1 de 9,66 m de planta (5,79 + 3,87), sin aviso de huérfano. */
    expect(r2.tramos).toHaveLength(1);
    expect(Number(r2.tramos[0].desgPlanta)).toBeCloseTo(9.66, 6);
    expect(avisos.map((a) => a.msg).join('\n')).not.toContain('sin rociadores no conectan');
    expect(avisos.map((a) => a.msg).join('\n')).not.toContain('no tocan la red');
  });

  it('extremo a 0,20 m del tronco (hueco de dibujo): conecta igual y no avisa «no tocan la red»', () => {
    /* Escala real de plano (200 px/m): la punta del ramal queda 40 px (0,20 m) antes del
     * tronco — fuera de los 0,10 m de contacto general, dentro de los 0,30 m de contacto
     * con tronco/montante. Debe entrar en conexiones (con al clúster) sin aviso. */
    const doc: DrawingData = {
      ramales: [
        {
          id: 'tronco',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [2000, 0],
            [2000, 1000],
          ],
          totalL: 10,
        },
        {
          id: 'r1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 500],
            [1960, 500],
          ],
          totalL: 9.8,
          accMed: { accMed0: 'rociador' },
        },
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 2000, y: 1000 }],
    };
    const { estado, avisos } = extraerGris(pisosEjemplo(doc));
    const r1 = estado.redes['p1'].ramales.find((r) => r.id === 'p1|r1')!;
    expect(r1.con).toBeTruthy();
    expect(avisos.map((a) => a.msg).join('\n')).not.toContain('no tocan la red');
  });

  it('hueco de 0,20 m frente al punto nombrado: el ramal adopta el nombre del nodo compartido', () => {
    /* Escala 100 px/m: RRCI1 termina 20 px ANTES del punto A (fuera del hit de 0,10 m),
     * pero el nodo A existe (fin='A' del ramal horizontal sobre RRCI7): RRCI1 toma ese
     * nombre como conexión aunque su propio extremo no haya registrado hit. */
    const doc: DrawingData = {
      ramales: [
        {
          id: 'tronco',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [20000, 0],
            [20000, 1000],
          ],
          totalL: 10,
        },
        {
          id: 'rrci7',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [4300, 2550],
            [4300, 4700],
          ],
          totalL: 21.5,
          ini: 'A',
        },
        {
          id: 'top',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 2550],
            [4300, 2550],
          ],
          totalL: 43,
          fin: 'A',
          accMed: { accMed0: 'rociador' },
        },
        {
          id: 'rrci1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 800],
            [4300, 800],
            [4300, 2530],
          ],
          totalL: 60,
          accMed: { accMed0: 'rociador' },
        },
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 20000, y: 1000 }],
    };
    const { estado, avisos } = extraerGris(pisosEjemplo(doc));
    const red = estado.redes.p1;
    const r1 = red.ramales.find((r) => r.id === 'p1|rrci1')!;
    expect(r1.con).not.toBe(red.raiz);
    expect(red.nodos?.[String(r1.con)]?.nombre).toBe('A');
    expect(red.ramales.find((r) => r.id === 'p1|top')?.con).toBe(r1.con);
    expect(avisos.map((a) => a.msg).join('\n')).not.toContain('rrci1');
  });

  it('tee entre sueltos DEFINIDA: la punta con nombre propio es el nudo; sin dos nudos definidos va a Ramales', () => {
    /* Ramal horizontal con rociadores; un vertical SIN rociadores apoya su punta sobre él en
     * (0,0) con ini='ARRANQUE' digitado — eso es la tee DEFINIDA y su letra es ese nombre.
     * Un segundo vertical cruza el ramal en X sin apoyarse (10,0): eso NO es intersección
     * (solo cuentan las tees). Ambos fuera de la red principal. */
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [90, 0],
            [100, 0],
          ],
          totalL: 10,
        },
        ramalRci(
          'suelto',
          [
            [-20, 0],
            [-10, 0],
            [20, 0],
          ],
          40,
          2,
          { label: 'RRCI2-P1', ini: 'INI-1', fin: 'FIN-1' },
        ),
        {
          id: 'h1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [0, 10],
          ],
          totalL: 10,
          label: 'RRCI7-P1',
          ini: 'ARRANQUE',
        },
        {
          id: 'h2',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [10, -10],
            [10, 10],
          ],
          totalL: 20,
        },
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 100, y: 0 }],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const r2 = estado.redes['p1'];
    /* El nudo de la tee es el nombre PROPIO digitado en la punta (ARRANQUE), no una letra
     * inventada de la serie; el cruce en X no crea nudo. */
    expect(Object.keys(r2.nodos || {})).toContain('ARRANQUE');
    expect(Object.keys(r2.nodos || {})).not.toContain('B');
    expect(Object.keys(r2.nodos || {})).not.toContain('C');
    const secciones = r2.tramos.filter((t) => t.sinConexion);
    /* Tramos del piso = solo secciones ENTRE DOS nudos definidos: aquí ninguna lo está
     * (cada sección toca un extremo libre), así que no hay secciones T sueltas; las piezas
     * sin rociadores y el anfitrión salen en Ramales del piso. */
    expect(secciones).toEqual([]);
    const porIdR = (id: string) => r2.ramales.find((r) => r.id === id)!;
    expect(porIdR('p1|suelto')).toMatchObject({ con: '', iniDibujo: 'INI-1', finDibujo: 'FIN-1' });
    expect(Number(porIdR('p1|suelto').Lr)).toBeCloseTo(40, 6);
    expect(porIdR('p1|h1')).toMatchObject({
      con: 'ARRANQUE',
      iniDibujo: 'ARRANQUE',
      finDibujo: '',
    });
    expect(Number(porIdR('p1|h1').Lr)).toBeCloseTo(10, 6);
    expect(porIdR('p1|h2')).toMatchObject({ con: '' });
    expect(Number(porIdR('p1|h2').Lr)).toBeCloseTo(20, 6);
  });

  it('ramal suelto con rociadores y punta DEFINIDA: el nombre propio es su conexión', () => {
    /* Horizontal CON rociadores (anfitrión) + vertical CON rociadores cuya punta apoya en
     * su cuerpo (ini='N1' digitado), a escala px de plano y 3 px por encima: la fila R del
     * vertical lleva con='N1' — sin definir el nudo, no se muestra nada (test siguiente). */
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [9000, 0],
            [10000, 0],
          ],
          totalL: 10,
        },
        ramalRci(
          'host',
          [
            [-2000, 0],
            [2000, 0],
          ],
          40,
          2,
        ),
        ramalRci(
          'vert',
          [
            [0, 3],
            [0, -1000],
          ],
          10.03,
          2,
          { ini: 'N1' },
        ),
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 10000, y: 0 }],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const r2 = estado.redes['p1'];
    expect(Object.keys(r2.nodos || {})).toContain('N1');
    expect(Object.keys(r2.nodos || {})).not.toContain('B');
    expect(r2.ramales.find((r) => r.id === 'p1|vert')?.con).toBe('N1');
    /* El anfitrión no apoya ningún extremo: sigue sin conexión (su cuerpo es el tronco
     * suelto, cortado en secciones sinConexion en el nudo definido). */
    expect(r2.ramales.find((r) => r.id === 'p1|host')?.con).toBe('');
  });

  it('tee entre sueltos SIN definir: no hay nudo, ni corte, ni conexión inventada', () => {
    /* Misma geometría que la anterior pero la punta del vertical NO trae ini/fin digitado:
     * primero definir el nudo con nombre propio; si no, no se muestra nada de esa
     * intersección — el anfitrión queda en UNA sola sección y el vertical sin conexión. */
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [9000, 0],
            [10000, 0],
          ],
          totalL: 10,
        },
        ramalRci(
          'host',
          [
            [-2000, 0],
            [2000, 0],
          ],
          40,
          2,
        ),
        ramalRci(
          'vert',
          [
            [0, 3],
            [0, -1000],
          ],
          10.03,
          2,
        ),
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 10000, y: 0 }],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const r2 = estado.redes['p1'];
    /* Solo queda la derivación A de la red principal: ni B ni ninguna letra nueva. */
    expect(Object.keys(r2.nodos || {})).toEqual(['A']);
    expect(r2.ramales.find((r) => r.id === 'p1|vert')?.con).toBe('');
    /* El anfitrión no está entre dos nudos definidos: ninguna sección suya va a Tramos;
     * queda solo su fila R entera en Ramales del piso. */
    const secHost = r2.tramos.filter(
      (t) => t.sinConexion && String(t.id || '').startsWith('p1|host'),
    );
    expect(secHost).toHaveLength(0);
    expect(r2.ramales.find((r) => r.id === 'p1|host')).toBeTruthy();
  });

  it('sección suelta ENTRE DOS nudos definidos sí va a Tramos del piso', () => {
    /* Horizontal sin rociadores con dos puntas definidas apoyadas (N1 en x=-10, N2 en
     * x=10): la sección central N1→N2 está entre dos nudos definidos → Tramos (T). Los
     * extremos libres del mismo trazo y las puntas sueltas van a Ramales del piso. */
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [9000, 0],
            [10000, 0],
          ],
          totalL: 10,
        },
        {
          id: 'host',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [-20, 0],
            [20, 0],
          ],
          totalL: 40,
        },
        {
          id: 'v1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [-10, 0],
            [-10, 10],
          ],
          totalL: 10,
          ini: 'N1',
        },
        {
          id: 'v2',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [10, 0],
            [10, 10],
          ],
          totalL: 10,
          ini: 'N2',
        },
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 10000, y: 0 }],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const r2 = estado.redes['p1'];
    /* La sección central N1→N2 está entre dos definidos y N2 recibe ramales: se PROMUEVE
     * a tramo real (sin sinConexion) para que entre al cálculo en cadena. */
    const secs = r2.tramos.filter((t) => t.de === 'N1' && t.a === 'N2');
    expect(secs).toHaveLength(1);
    expect(secs[0].sinConexion).toBe(true);
    expect(Number(secs[0].L)).toBeCloseTo(20, 6);
    /* Una pieza no sale en las DOS tablas (ped. usuario): el anfitrión ya emitió su sección
     * en Tramos, así que su fila entera no se repite en Ramales. Las puntas sí. */
    expect(r2.ramales.some((r) => r.id === 'p1|host')).toBe(false);
    expect(r2.ramales.some((r) => r.id === 'p1|v1')).toBe(true);
    expect(r2.ramales.some((r) => r.id === 'p1|v2')).toBe(true);
  });

  it('H-02: suelto con NF en el extremo libre (k=0) conserva su tramo intermedio', () => {
    /* Igual que la anterior pero el anfitrión trae un rociador NF dibujado en su punta
     * libre (roci=0, dib=1): su sección R de extremo salía con el id pelado, entraba en
     * `basesConRociadores` y el dedup borraba el tramo intermedio N1→N2 del mismo trazo.
     * Con sufijo de sección (#s0r/#s1t) ambas piezas sobreviven. */
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [9000, 0],
            [10000, 0],
          ],
          totalL: 10,
        },
        {
          id: 'hostNF',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [-20, 0],
            [20, 0],
          ],
          totalL: 40,
          accMed: { accMed0: 'rociadorNF' },
        },
        {
          id: 'v1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [-10, 0],
            [-10, 10],
          ],
          totalL: 10,
          ini: 'N1',
        },
        {
          id: 'v2',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [10, 0],
            [10, 10],
          ],
          totalL: 10,
          ini: 'N2',
        },
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 10000, y: 0 }],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const r2 = estado.redes['p1'];
    const secs = r2.tramos.filter((t) => t.de === 'N1' && t.a === 'N2');
    expect(secs).toHaveLength(1);
    expect(secs[0].id).toBe('p1|hostNF#s1t');
    const extremo = r2.ramales.find((r) => r.id === 'p1|hostNF#s0r');
    expect(extremo).toBeTruthy();
    expect(extremo!.dib).toBe(1);
  });

  it('trazo con rociadores: su sección entre definidos va a Tramos con la etiqueta PELADA (sin #2)', () => {
    /* RRCI6 con rociadores y dos puntas definidas apoyadas (N1 en x=-10, N2 en x=10): las
     * secciones de extremo salen como Ramales y la central N1→N2 como Tramo — es el PRIMER
     * tramo con ese nombre, así que no lleva sufijo (el #n solo numera tramos homónimos). */
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [9000, 0],
            [10000, 0],
          ],
          totalL: 10,
        },
        ramalRci(
          'host6',
          [
            [-20, 0],
            [20, 0],
          ],
          40,
          2,
          { label: 'RRCI6' },
        ),
        {
          id: 'v1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [-10, 0],
            [-10, 10],
          ],
          totalL: 10,
          ini: 'N1',
        },
        {
          id: 'v2',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [10, 0],
            [10, 10],
          ],
          totalL: 10,
          ini: 'N2',
        },
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 10000, y: 0 }],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const r2 = estado.redes['p1'];
    const secs = r2.tramos.filter((t) => t.de === 'N1' && t.a === 'N2');
    expect(secs).toHaveLength(1);
    expect(secs[0].nombre).toBe('RRCI6');
  });

  it('vertical del tronco con nombre propio en el remoto: sale como TRAMO hacia la derivación (B no queda sin salida)', () => {
    /* RRCI6 vertical sin rociadores: punta A en la derivación (montante ahí) y punta B
     * apoyada sobre RRCI8 con fin='B'. La pieza del tronco nace en B (nombre propio) →
     * tramo B→derivación, no fila R con=derivación (con eso B quedaba sin salida). */
    const doc: DrawingData = {
      ramales: [
        ramalRci(
          'sup',
          [
            [-20, 10],
            [0, 10],
          ],
          20,
          1,
          { label: 'RRCI5' },
        ),
        {
          id: 'vert',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 10],
            [0, -10],
          ],
          totalL: 20,
          label: 'RRCI6',
          ini: 'A',
          fin: 'B',
        },
        ramalRci(
          'inf',
          [
            [-20, -10],
            [20, -10],
          ],
          40,
          2,
          { label: 'RRCI8' },
        ),
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 0, y: 10 }],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const r2 = estado.redes['p1'];
    const tVert = r2.tramos.find((t) => t.id === 'p1|vert');
    expect(tVert).toBeTruthy();
    expect(tVert!.a).toBe(r2.raiz);
    const infIzq = r2.ramales.find((r) => r.id === 'p1|inf#s0r');
    expect(tVert!.de).toBe(infIzq?.con);
  });

  it('cadena dibujada alejándose de la derivación: los tramos sueltos se orientan hacia la raíz (D con salida)', () => {
    /* A(derivación)→B por la vertical del tronco; B→C sobre el ramal suelto largo; C→D→F
     * por la vertical derecha, todo dibujado alejándose de la raíz. La punta de la vertical
     * del tronco sobre el ramal suelto corta ahí (B), y cada tramo entre definidos se
     * orienta hacia la derivación: F→D→C→B→A (si no, D quedaba «sin salida»). */
    const doc: DrawingData = {
      scaleM: 37.8,
      ramales: [
        ramalRci(
          'sup',
          [
            [-20, 10],
            [0, 10],
          ],
          20,
          1,
          { label: 'RRCI5' },
        ),
        {
          id: 'vert',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 10],
            [0, -10],
          ],
          totalL: 20,
          label: 'RRCI6',
          ini: 'A',
          fin: 'B',
        },
        ramalRci(
          'horC',
          [
            [-30, -10],
            [30, -10],
          ],
          60,
          2,
          { label: 'RRCI7', fin: 'C' },
        ),
        {
          id: 'vertR',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [30, 20],
            [30, -40],
          ],
          totalL: 60,
          label: 'RRCI9',
        },
        ramalRci(
          'horD',
          [
            [-10, -25],
            [30, -25],
          ],
          40,
          1,
          { label: 'RRCI8', fin: 'D' },
        ),
        ramalRci(
          'horF',
          [
            [-10, -38],
            [30, -38],
          ],
          40,
          1,
          { label: 'RRCI8', fin: 'F' },
        ),
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 0, y: 10 }],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const r2 = estado.redes['p1'];
    const nombreDe = (clave: string): string => r2.nodos?.[clave]?.nombre || clave;
    const pares = r2.tramos.map((t) => `${nombreDe(String(t.de))}→${nombreDe(String(t.a))}`);
    expect(pares).toContain('B→A');
    expect(pares).toContain('C→B');
    expect(pares).toContain('D→C');
    expect(pares).toContain('F→D');
    /* Ninguna PIEZA sale a la vez en Tramos y en Ramales (ped. usuario: RRCI6 duplicado):
     * el mismo id exacto nunca está en ambas tablas. La fila entera CON rociadores de un
     * trazo partido sí coexiste con su sección intermedia T —son piezas distintas con
     * sufijo propio— porque borrarla por colisión de id perdía sus rociadores (H-02). */
    const idsT = new Set(r2.tramos.map((t) => String(t.id || '')));
    expect(r2.ramales.filter((r) => idsT.has(String(r.id || ''))).map((r) => r.id)).toEqual([]);
    /* H-02: horC conserva su fila entera en Ramales con fluDib=2 (antes la sección C→B
     * heredaba su id pelado y el dedup borraba la fila entera en silencio). */
    expect(r2.ramales.find((r) => r.id === 'p1|horC')?.fluDib).toBe(2);
  });

  it('H-03: conector a ramal suelto nombrado «X» conecta con la misma clave (sin nudo huérfano)', () => {
    /* Vertical-manual c1 desde la derivación hasta el extremo fin='X' del ramal suelto:
     * la caminata de conectores reserva la clave X en ese punto y la pasada de sueltos la
     * reutiliza ahí. Antes sueltos veía X en clavesDeRed y asignaba otra clave en el
     * mismo punto: el conector llegaba a un nudo fantasma y el ramal a otro. */
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [100, 0],
          ],
          totalL: 100,
        },
        {
          id: 'c1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [40, 10],
          ],
          totalL: 41.23,
        },
        ramalRci(
          'sueltoX',
          [
            [20, 10],
            [40, 10],
          ],
          20,
          1,
          { fin: 'X' },
        ),
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 0, y: 0 }],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const r2 = estado.redes['p1'];
    const conector = r2.tramos.find((t) => t.id === 'p1|c1');
    expect(conector).toBeTruthy();
    /* Orientado hacia la raíz: X (extremo suelto) → derivación. */
    expect(conector!.de).toBe('X');
    expect(conector!.a).toBe(r2.raiz);
    /* El ramal suelto conecta en LA MISMA clave X y el nudo queda definido con su nombre. */
    expect(r2.ramales.find((r) => r.id === 'p1|sueltoX')?.con).toBe('X');
    expect(r2.nodos?.['X']?.nombre).toBe('X');
  });

  it('H-03: dos conectores homónimos lejanos reciben claves distintas', () => {
    /* Dos ramales sueltos con fin='X' en puntos lejanos, cada uno tocado por su conector
     * desde la derivación: el primero conserva X; el segundo recibe clave automática.
     * Cada ramal conecta en la clave de SU conector (antes ambos compartían la X). */
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [300, 0],
          ],
          totalL: 300,
        },
        {
          id: 'c1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [40, 10],
          ],
          totalL: 41.23,
        },
        ramalRci(
          'suelto1',
          [
            [20, 10],
            [40, 10],
          ],
          20,
          1,
          { fin: 'X' },
        ),
        {
          id: 'c2',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [240, 10],
          ],
          totalL: 240.21,
        },
        ramalRci(
          'suelto2',
          [
            [220, 10],
            [240, 10],
          ],
          20,
          1,
          { fin: 'X' },
        ),
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 0, y: 0 }],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const r2 = estado.redes['p1'];
    const con1 = r2.tramos.find((t) => t.id === 'p1|c1');
    const con2 = r2.tramos.find((t) => t.id === 'p1|c2');
    expect(con1).toBeTruthy();
    expect(con2).toBeTruthy();
    /* Extremo lejano de cada conector (el otro es la derivación, hacia donde se orientan). */
    const extremoSuelto = (f: NonNullable<typeof con1>): string =>
      String(f.de === r2.raiz ? f.a : f.de);
    expect(extremoSuelto(con1!)).toBe('X');
    expect(extremoSuelto(con2!)).toBeTruthy();
    expect(extremoSuelto(con2!)).not.toBe('X');
    /* Cada suelto conecta en la clave de su propio conector: grafo conectado en ambos. */
    expect(r2.ramales.find((r) => r.id === 'p1|suelto1')?.con).toBe(extremoSuelto(con1!));
    expect(r2.ramales.find((r) => r.id === 'p1|suelto2')?.con).toBe(extremoSuelto(con2!));
    expect(r2.nodos?.[extremoSuelto(con2!)]?.nombre).toBe('X');
  });

  it('extremo remoto del tronco nombrado solo en la punta del trazo que llega: la pieza sale como TRAMO', () => {
    /* Igual que la vertical RRCI6→B, pero el texto 'B' vive SOLO en el fin del ramal
     * inferior que apoya la punta remota de la vertical (la vertical no trae texto).
     * El punto B sí es un nudo definido: la pieza B→A es tramo (no fila R) y el ramal
     * inferior conecta con=B. */
    const doc: DrawingData = {
      ramales: [
        ramalRci(
          'sup',
          [
            [-20, 10],
            [0, 10],
          ],
          20,
          1,
          { label: 'RRCI5' },
        ),
        {
          id: 'vert',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 10],
            [0, -10],
          ],
          totalL: 20,
          label: 'RRCI6',
          ini: 'A',
        },
        {
          id: 'inf',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [-20, -10],
            [0, -10],
          ],
          totalL: 20,
          label: 'RRCI8',
          fin: 'B',
        },
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 0, y: 10 }],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const r2 = estado.redes['p1'];
    const tVert = r2.tramos.find((t) => t.id === 'p1|vert');
    expect(tVert, 'la vertical entre A y B es tramo, no ramal').toBeTruthy();
    expect(tVert!.a).toBe(r2.raiz);
    /* El extremo B es el nudo definido en el punto (nombre propio de la punta que llega). */
    expect(r2.nodos?.[String(tVert!.de ?? '')]?.nombre).toBe('B');
  });

  it('código automático en la punta (C90C) NO define nudo: es del motor, no del usuario', () => {
    /* La detección de conexiones estampa abreviaturas de accesorio (codo90rc → 'C90C') y
     * nombres de otros ramales (RRCI9…) en ini/fin: eso no es un nombre propio digitado y
     * no debe crear nudo alguno (en el dibujo del usuario aparecían C90C/RRCI9 de más). */
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [9000, 0],
            [10000, 0],
          ],
          totalL: 10,
        },
        ramalRci(
          'host',
          [
            [-2000, 0],
            [2000, 0],
          ],
          40,
          2,
        ),
        ramalRci(
          'vert',
          [
            [0, 3],
            [0, -1000],
          ],
          10.03,
          2,
          { ini: 'C90C' },
        ),
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 10000, y: 0 }],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const r2 = estado.redes['p1'];
    expect(Object.keys(r2.nodos || {})).toEqual(['A']);
    expect(r2.ramales.find((r) => r.id === 'p1|vert')?.con).toBe('');
  });

  it('rociadores sembrados NF: dibujados los cuenta todos y fluyen solo los activados', () => {
    /* Como los siembra el motor: cabeza accesorioInicio + cuerpo accMed, todos nacen
     * rociadorNF#N (sin flujo) salvo los activados. DIBUJADOS debe contarlos TODOS,
     * FLUYEN solo los activados — y el brazo sale de la geometría real. */
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [3.87, 0],
          ],
          totalL: 3.87,
        },
        {
          id: 't2',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [3.87, 0],
            [5.79, 0],
          ],
          totalL: 1.92,
        },
        {
          id: 'r1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, -10],
            [0, -7],
            [0, -4],
            [0, 0],
          ],
          totalL: 10,
          accesorioInicio: 'rociadorNF#12',
          accMed: { accMed1: 'rociador#13', accMed2: 'rociadorNF#15' },
        },
      ],
      bajantes: [montanteRci()],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const r1 = estado.redes['p1'].ramales.find((r) => r.id === 'p1|r1')!;
    expect(r1.dib).toBe(3);
    expect(r1.fluDib).toBe(1);
    /* Rango dibujado ROC-12…15 de la fila (columna «Rociadores n.º»). */
    expect(r1.rocDibIni).toBe(12);
    expect(r1.rocDibFin).toBe(15);
  });

  it('rociadores SIN número en el dibujo: reciben correlativo y el rango sale igual', () => {
    /* Colocados a mano sin renumerar ('rociadorNF'/'rociador' sin #): la columna debe
     * mostrar sus números igual (fluya o no) — se les asigna el siguiente libre. */
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [3.87, 0],
          ],
          totalL: 3.87,
        },
        {
          id: 't2',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [3.87, 0],
            [5.79, 0],
          ],
          totalL: 1.92,
        },
        {
          id: 'r1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, -10],
            [0, -7],
            [0, -4],
            [0, 0],
          ],
          totalL: 10,
          accesorioInicio: 'rociadorNF',
          accMed: { accMed1: 'rociador', accMed2: 'rociadorNF' },
        },
      ],
      bajantes: [montanteRci()],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const r1 = estado.redes['p1'].ramales.find((r) => r.id === 'p1|r1')!;
    expect(r1.dib).toBe(3);
    expect(r1.fluDib).toBe(1);
    expect(r1.rocDibIni).toBe(1);
    expect(r1.rocDibFin).toBe(3);
  });

  it('mezcla numerados y sin numerar: el correlativo respeta los #N reales y la lista ordena ascendente', () => {
    /* RRCI1 sin # (recibe 1–3 en orden de dibujo) y RRCI3 con #12 real: el rango de RRCI1
     * queda ANTES que el de RRCI3 (antes los sin número iban tras el máximo existente y
     * la lista salía RRCI3 primero). */
    const doc = docP1();
    const r2 = doc.ramales!.find((r) => r.id === 'r2')!;
    r2.accMed = { accMed0: 'rociadorNF', accMed1: 'rociadorNF' };
    delete r2.accesorioInicio;
    const r1 = doc.ramales!.find((r) => r.id === 'r1')!;
    r1.accMed = {};
    delete r1.accesorioInicio;
    const r3 = doc.ramales!.find((r) => r.id === 'r3')!;
    r3.accMed = {};
    r3.accesorioFin = 'rociadorNF#12';
    const { estado } = extraerGris(pisosEjemplo(doc));
    const filaR2 = estado.redes['p1'].ramales.find((r) => r.id === 'p1|r2')!;
    const filaR3 = estado.redes['p1'].ramales.find((r) => r.id === 'p1|r3')!;
    expect(filaR2.rocDibIni).toBeLessThan(Number(filaR3.rocDibIni));
    expect(filaR3.rocDibIni).toBe(12);
  });

  it('ramal suelto dibujado del extremo remoto a la intersección: posDib desde la punta libre', () => {
    /* La punta (fin='B') apoya en un horizontal suelto: entra por la pasada de sueltos,
     * DESPUÉS del bucle de filas — sin inferir la conexión desde el nombre, posDib se
     * medía al revés (desde la intersección) y el brazo salía 18,00 en vez de ~0,95.
     * Aquí: rociadores a 0 y 4 m de la punta libre → posDib [0, 4], con='B'. */
    const doc: DrawingData = {
      ramales: [
        {
          id: 'tronco',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [30, 0],
            [30, 10],
          ],
          totalL: 10,
        },
        {
          id: 'host',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 5],
            [20, 5],
          ],
          totalL: 20,
          accMed: { accMed0: 'rociador' },
        },
        {
          id: 'tip',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [10, 12],
            [10, 8],
            [10, 5],
          ],
          totalL: 7,
          fin: 'B',
          accMed: { accMed0: 'rociador', accMed1: 'rociador' },
        },
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 30, y: 10 }],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const tip = estado.redes['p1'].ramales.find((r) => r.id === 'p1|tip')!;
    expect(tip.con).toBe('B');
    expect(tip.posDib).toEqual([0, 4]);
    expect(tip.posConDib).toBe(7);
  });

  it('conector a MITAD del tronco: crea nudo nuevo (letra tras la derivación) y corta las piezas', () => {
    const { estado: e2 } = extraerGris(
      pisosEjemplo(
        docConector([
          [0, -10],
          [2, 0],
        ]),
      ),
    );
    const r2 = e2.redes['p1'];
    /* A(0), B(3.87), deriv C(5.79) + nudo nuevo D en pos 2 → tronco en 3 piezas + conector. */
    expect(Object.keys(r2.nodos || {}).sort()).toEqual(['A', 'B', 'C', 'D']);
    expect(r2.tramos.map((t) => `${t.nombre}:${t.de}-${t.a}`)).toEqual([
      'T1:A-D',
      'T2:D-B',
      'T3:B-C',
      'T4:A-D',
    ]);
  });
});

describe('extraerGris — RUTA CRÍTICA por flechas (la cola pts[0] es el lado de aguas arriba)', () => {
  /** docP1 + un ramal extra `r6` cuya COLA toca el tronco a mitad (pos 1.05) y cuya CABEZA
   *  toca el cuerpo de R3 (distancia 0). Geométricamente la cabeza gana (d=0 < 0,05); con la
   *  doctrina de flechas la COLA manda y el ramal conecta en el nudo NUEVO de su cola. */
  function docFlechas(): DrawingData {
    const d = docP1();
    d.ramales!.push(
      ramalRci(
        'r6',
        [
          [1.05, 0],
          [3.87, -2],
        ],
        3.3,
        1,
      ),
    );
    return d;
  }
  const { estado } = extraerGris(pisosEjemplo(docFlechas()));
  const red = estado.redes['p1'];
  /** Nudo de conexión de R3 (la base, sin flecha conflictiva): 'C' con el ramal flecha en B. */
  const r3Con = (r: ReturnType<typeof extraerGris>['estado']['redes'][string]): string =>
    r.ramales.find((x) => x.id === 'p1|r3')?.con || '';

  it('la flecha manda sobre la geometría: el ramal conecta en el nudo de su COLA, no en la cabeza más cercana', () => {
    const r6 = red.ramales.find((r) => r.id === 'p1|r6');
    expect(r6).toBeTruthy();
    /* La cola (1.05, 0) crea su PROPIO nudo a mitad del tronco (letra B por posición) y ahí
     * conecta. Geométricamente la cabeza ganaba (d=0 del cuerpo de R3 → nudo C): la flecha
     * manda. La derivación pasa a ser la última letra (D). */
    expect(r6?.con).toBe('B');
    expect(r3Con(red)).toBe('C');
    expect(Object.keys(red.nodos || {}).sort()).toEqual(['A', 'B', 'C', 'D']);
  });

  it('sin contacto en la cola: fallback a la cabeza (trazos dibujados al revés / dibujos viejos)', () => {
    const d2 = docP1();
    d2.ramales!.push(
      ramalRci(
        'r7',
        [
          [9, -8],
          [4, 0],
        ],
        8.06,
        1,
      ),
    ); // cola flotando, cabeza en tronco
    const { estado: e2 } = extraerGris(pisosEjemplo(d2));
    const r7 = e2.redes['p1'].ramales.find((r) => r.id === 'p1|r7');
    expect(r7?.con).toBe('C'); // la cabeza conecta como siempre (pos 4.0 = nudo propio tras B)
  });
});

describe('extraerGris — estructura contra el ejemplo de verificación', () => {
  const { estado, montDibujo, avisos } = extraerGris(pisosEjemplo());

  it('pisos: uno por plano, ordenados por NPT ascendente, con id estable = planId', () => {
    expect(estado.pisos.rows.map((f) => f.nombre)).toEqual(['P1', 'P2', 'P3']);
    expect(estado.pisos.rows.map((f) => Number(f.npt))).toEqual([0, 6.1, 12.2]);
    expect(estado.pisos.rows.map((f) => (f as PisoRow & { planId: string }).planId)).toEqual([
      'p1',
      'p2',
      'p3',
    ]);
  });

  it('red bajo la clave del planId; ramales en orden de dibujo (remoto primero) con 5/5/6 rociadores', () => {
    const red = estado.redes['p1'];
    expect(red).toBeTruthy();
    expect(estado.redes['p2']).toBeUndefined();
    expect(red.ramales.map((r) => r.nombre)).toEqual(['R1', 'R2', 'R3']);
    expect(red.ramales.map((r) => Number(r.dib))).toEqual([5, 5, 6]);
    expect(red.ramales.map((r) => r.con)).toEqual(['A', 'A', 'B']);
    expect(red.ramales.map((r) => Number(r.Lr))).toEqual([18.67, 22.2, 26.07]);
    /* Ids estables = planId|idTrazo (no los nombres: R2 del dibujo no se llama R2 aquí). */
    expect(red.ramales.map((r) => r.id)).toEqual(['p1|r2', 'p1|r1', 'p1|r3']);
    /* R1 colineal con el tronco no gira (sin tee); los perpendiculares sí (tee auto). */
    expect(Number(red.ramales[0].tee)).toBe(0);
    expect(Number(red.ramales[1].tee)).toBe(1);
    expect(Number(red.ramales[2].tee)).toBe(1);
  });

  it('nudos A, B, C con la derivación como última letra; zRam = techo 5.30', () => {
    const red = estado.redes['p1'];
    expect(Object.keys(red.nodos || {})).toEqual(['A', 'B', 'C']);
    expect(red.raiz).toBe('C');
    expect(Number(red.zRam)).toBe(5.3);
    expect(red.nodos?.A?.z).toBe('');
    expect(Number(red.nodos?.C?.z)).toBe(2.5);
  });

  it('T2 hacia la derivación: L = 1.92 de planta + 2.80 de bajada (5.30 − 2.50) y 2 codos', () => {
    const red = estado.redes['p1'];
    expect(red.tramos.map((t) => t.nombre)).toEqual(['T1', 'T2']);
    expect(red.tramos[0]).toMatchObject({ de: 'A', a: 'B', id: 'p1|t1' });
    expect(Number(red.tramos[0].L)).toBeCloseTo(3.87, 6);
    expect(Number(red.tramos[1].L)).toBeCloseTo(4.72, 6);
    expect(Number(red.tramos[1].desgPlanta)).toBeCloseTo(1.92, 6);
    expect(Number(red.tramos[1].desgBajada)).toBeCloseTo(2.8, 6);
    expect(Number(red.tramos[1].c90)).toBe(2);
    expect(Number(red.tramos[1].tee)).toBe(0);
  });

  it('montante presente con altDeriv por defecto (2.5) y material/diámetro por defecto', () => {
    expect(estado.montantes).toHaveLength(1);
    expect(estado.montantes[0]).toMatchObject({ id: 'p1|m1', nombre: 'MRCI1', pisos: [0] });
    expect(estado.mont.hD).toBe(''); // ped. usuario 2026-11-20: celdas vacías sin dibujo
    expect(estado.mont.mat).toBe('');
    expect(estado.mont.dn).toBe('');
    expect(montDibujo).toEqual({ mat: null, dn: null, altDeriv: null });
    expect(avisos).toEqual([]);
  });

  it('altDeriv dibujada en el montante manda sobre el default (contrato Fase 2)', () => {
    const doc = docP1();
    doc.bajantes = [montanteRci({ altDeriv: 2.8 })];
    const g = extraerGris(pisosEjemplo(doc));
    expect(Number(g.estado.mont.hD)).toBe(2.8);
    expect(g.montDibujo.altDeriv).toBe(2.8);
    /* La bajada del T2 se recalcula: 5.30 − 2.80 = 2.50 → L = 1.92 + 2.50 = 4.42. */
    expect(Number(g.estado.redes['p1'].tramos[1].L)).toBeCloseTo(4.42, 6);
    /* Con opciones.techo la tipología manda: 3.00 − 2.80 = 0.20 de bajada. */
    const g2 = extraerGris(pisosEjemplo(doc), { techo: 3 });
    expect(Number(g2.estado.redes['p1'].tramos[1].desgBajada)).toBeCloseTo(0.2, 6);
  });

  it('opciones.techo de la tipología manda: zRam = techo y la bajada se recalcula', () => {
    /* HtFt de la tipología = 4.0 m (13.12 ft): zRam nace con el techo real, no con el 5.30. */
    const g = extraerGris(pisosEjemplo(), { techo: 4 });
    expect(Number(g.estado.redes['p1'].zRam)).toBe(4);
    /* Bajada: 4.00 − 2.50 = 1.50 → T2 L = 1.92 + 1.50 = 3.42. */
    expect(Number(g.estado.redes['p1'].tramos[1].desgBajada)).toBeCloseTo(1.5, 6);
    expect(Number(g.estado.redes['p1'].tramos[1].L)).toBeCloseTo(3.42, 6);
  });
});

describe('extraerGris — ronda-trip idempotente (ids estables)', () => {
  it('dos extracciones de los mismos trazos producen el mismo estado', () => {
    const a = extraerGris(pisosEjemplo());
    const b = extraerGris(pisosEjemplo());
    expect(JSON.stringify(a.estado.redes)).toEqual(JSON.stringify(b.estado.redes));
    expect(JSON.stringify(a.estado.pisos.rows)).toEqual(JSON.stringify(b.estado.pisos.rows));
    expect(JSON.stringify(a.estado.montantes)).toEqual(JSON.stringify(b.estado.montantes));
  });
});

describe('mezclarOverrides — lo amarillo sobrevive por id estable', () => {
  it('primera exportación sin prev: estado gris completo, sin huérfanos, formatVersion 1', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    expect(m1.formatVersion).toBe(RCI_FORMAT_VERSION);
    expect(RCI_FORMAT_VERSION).toBe(1);
    expect(m1.huerfanos).toEqual([]);
    expect(m1.estado.redes['p1'].ramales).toHaveLength(3);
  });

  it('fluyen/diámetro/tanque/notas digitados sobreviven a una re-exportación', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    prev.redes['p1'].ramales[0].fluyen = 3;
    prev.redes['p1'].ramales[0].dn = '1"';
    prev.redes['p1'].ramales[2].S = 3.5;
    prev.redes['p1'].tramos[1].esp = 'DF';
    prev.tanque.vextra = 5;
    prev.notas = 'mis notas';
    prev.pisos.rows[0].riesgo = 'Riesgo ordinario';
    prev.pisos.rows[0].Dmuro = '1.75';
    prev.pisos.rows[0].pisoTipo = 'A';
    prev.pisos.rows[0].zonasInicializadas = true;
    prev.pisos.tipoRep = { A: prev.pisos.rows[0].nombre };

    /* Renombrar en el DIBUJO (code/label): el id interno no cambia. */
    const docRen = docP1();
    (docRen.ramales![2] as RawElement).code = 'R-99';
    (docRen.ramales![2] as RawElement).label = 'ramal renombrado';
    (docRen.bajantes![0] as RawElement).code = 'MRCI-2';
    const g2 = extraerGris(pisosEjemplo(docRen));
    const m2 = mezclarOverrides(g2, prev);

    expect(m2.estado.redes['p1'].ramales[0].fluyen).toBe(3);
    expect(m2.estado.redes['p1'].ramales[0].dn).toBe('1"');
    expect(m2.estado.redes['p1'].ramales[2].S).toBe(3.5);
    expect(m2.estado.redes['p1'].tramos[1].esp).toBe('DF');
    expect(m2.estado.tanque.vextra).toBe(5);
    expect(m2.estado.notas).toBe('mis notas');
    /* El nombre se regenera (no tomó el code renombrado) y el piso renombrado conserva lo digitado. */
    expect(m2.estado.redes['p1'].ramales[0].nombre).toBe('R1');
    expect(m2.estado.pisos.rows[0].nombre).toBe('P1');
    expect(m2.estado.pisos.rows[0].riesgo).toBe('Riesgo ordinario');
    /* DMR digitada por piso sobrevive a la re-extracción (antes caía y sembrarRci
     * re-sembraba la global — el valor "volvía a 2" al re-ingresar). */
    expect(m2.estado.pisos.rows[0].Dmuro).toBe('1.75');
    expect(m2.estado.pisos.rows[0].zonasInicializadas).toBe(true);
    expect(m2.estado.pisos.tipoRep).toEqual(prev.pisos.tipoRep);
    expect(m2.estado.montantes[0].nombre).toBe('MRCI-2');
    expect(m2.huerfanos).toEqual([]);
  });

  it('secciones amarillas completas del ejemplo de verificación sobreviven', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const ej = ejemploVerificacion();
    const prev = {
      ...m1.estado,
      meta: ej.meta,
      clas: ej.clas,
      bomba: ej.bomba,
      sia: ej.sia,
      notas: ej.notas,
    };
    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m2.estado.meta.proyecto).toContain('Ejemplo de verificación');
    expect(m2.estado.clas.riesgo).toBe('Riesgo leve');
    expect(Number(m2.estado.bomba.margen)).toBe(0.1);
    expect(m2.estado.notas).toContain('T2');
  });

  it('migración: el almacenamiento «Sí» global solo queda en los pisos dueños de fichas', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    prev.clas.almacen = 'Sí';
    prev.clas.zonasAlmacenamiento = [
      {
        id: 'z1',
        piso: String(prev.pisos.rows[0].planId || prev.pisos.rows[0].planta),
        nombre: 'Bodega',
      },
    ];
    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m2.estado.pisos.rows[0].almacen).toBe('Sí');
    expect(m2.estado.pisos.rows.slice(1).every((f) => f.almacen === '')).toBe(true);
    /* La decisión explícita del piso se respeta aunque el global siga «Sí» (idempotente). */
    prev.pisos.rows[0].almacen = 'No';
    const m3 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m3.estado.pisos.rows[0].almacen).toBe('No');
    /* Sin fichas el «Sí» global no se propaga a ningún piso (arrume histórico aparte). */
    prev.pisos.rows[0].almacen = '';
    prev.clas.zonasAlmacenamiento = [];
    const m4 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m4.estado.pisos.rows.every((f) => f.almacen === '')).toBe(true);
  });

  it('id eliminado del gris → huérfanos con sus datos, sin borrarlos del prev', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    prev.redes['p1'].ramales[2].fluyen = 2;

    const docSin = docP1();
    docSin.ramales = docSin.ramales!.filter((r) => r.id !== 'r3');
    const m3 = mezclarOverrides(extraerGris(pisosEjemplo(docSin)), prev);

    expect(m3.estado.redes['p1'].ramales).toHaveLength(2);
    /* Sin R3 el nudo B desaparece: el tronco se coalesce en un solo T1 (p1|t1) y el row previo
       del T2 (p1|t2) queda sin dueño — la HU exige avisar, no borrar en silencio. */
    expect(m3.huerfanos).toHaveLength(2);
    expect(m3.huerfanos[0]).toMatchObject({ tipo: 'ramal', red: 'p1', id: 'p1|r3', nombre: 'R3' });
    expect(
      m3.huerfanos[0].fila && Number((m3.huerfanos[0].fila as { fluyen: number }).fluyen),
    ).toBe(2);
    expect(m3.huerfanos[1]).toMatchObject({ tipo: 'tramo', red: 'p1', id: 'p1|t2', nombre: 'T2' });
    /* El prev no se muta: los datos digitados siguen vivos en él (la UI decide qué hacer). */
    expect(prev.redes['p1'].ramales[2].fluyen).toBe(2);
    expect(prev.redes['p1'].tramos).toHaveLength(2);
  });

  it('hD digitado del montante sobrevive cuando el dibujo no trae altDeriv, y el dibujo manda cuando sí', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    prev.mont.hD = 3.1;
    /* Dibujo silente: sobrevive lo digitado. */
    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(Number(m2.estado.mont.hD)).toBe(3.1);
    /* Dibujo con altDeriv: manda el dibujo. */
    const doc = docP1();
    doc.bajantes = [montanteRci({ altDeriv: 2.2 })];
    const m3 = mezclarOverrides(extraerGris(pisosEjemplo(doc)), prev);
    expect(Number(m3.estado.mont.hD)).toBe(2.2);
  });

  it('raiz/zRam/cota de derivación digitados en la red sobreviven; nudo nuevo del gris se añade', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    prev.redes['p1'].raiz = 'B';
    prev.redes['p1'].zRam = 4.2;
    prev.redes['p1'].nodos!['C'].z = 2.9;
    delete prev.redes['p1'].nodos!.B; // nudo nuevo para el merge: lo aporta el gris

    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m2.estado.redes['p1'].raiz).toBe('B');
    expect(Number(m2.estado.redes['p1'].zRam)).toBe(4.2);
    expect(Number(m2.estado.redes['p1'].nodos?.C?.z)).toBe(2.9);
    /* El nudo B reaparece con la cota del dibujo (vacía) y A sigue sin cota digitada. */
    expect(m2.estado.redes['p1'].nodos?.B?.z).toBe('');
    expect(m2.estado.redes['p1'].nodos?.A?.z).toBe('');
  });

  it('red sin prev en el merge (clave nueva) sale completa del gris', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    prev.redes['p1'].zRam = 4.2;
    delete (prev.redes as Record<string, unknown>)['p1'];

    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(Number(m2.estado.redes['p1'].zRam)).toBe(5.3);
    expect(m2.estado.redes['p1'].raiz).toBe('C');
    expect(Number(m2.estado.redes['p1'].nodos?.C?.z)).toBe(2.5);
  });

  it('el orden manual de ramales (moverRamal) sobrevive al re-merge; el gris aporta por id', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    /* [R1(p1|r2), R2(p1|r1), R3(p1|r3)] → [p1|r3, p1|r2, p1|r1] con fluyen digitado. */
    const [a, b, c] = prev.redes['p1'].ramales;
    prev.redes['p1'].ramales = [c, a, b];
    prev.redes['p1'].ramales[0].fluyen = 4;

    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m2.estado.redes['p1'].ramales.map((r) => r.id)).toEqual(['p1|r3', 'p1|r2', 'p1|r1']);
    expect(Number(m2.estado.redes['p1'].ramales[0].fluyen)).toBe(4);
    /* La geometría gris sigue atada al id (dib 6/5/5) aunque el orden haya cambiado. */
    expect(m2.estado.redes['p1'].ramales.map((r) => Number(r.dib))).toEqual([6, 5, 5]);
    expect(m2.huerfanos).toEqual([]);
  });

  it('ramal nuevo del gris entra al final del orden previo', () => {
    /* El prev se construyó con un dibujo sin R3 (p1|r3); el dibujo de HOY lo trae. */
    const docSin = docP1();
    docSin.ramales = docSin.ramales!.filter((r) => r.id !== 'r3');
    const prev = mezclarOverrides(extraerGris(pisosEjemplo(docSin)), null).estado;

    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m2.estado.redes['p1'].ramales.map((r) => r.id)).toEqual(['p1|r2', 'p1|r1', 'p1|r3']);
    expect(m2.huerfanos).toEqual([]);
  });
});

describe('extraerGris — export sin montante y ramal final de derivación', () => {
  it('(a) doc sin montante: la red se exporta con sus filas R, raíz vacía y sin avisos de «no se exporta»', () => {
    const doc = docP1();
    doc.bajantes = []; // sin montante, sin fantasmas
    const { estado, avisos } = extraerGris(pisosEjemplo(doc));
    const red = estado.redes['p1'];
    expect(red).toBeTruthy();
    expect(red.raiz).toBe(''); // red sin raíz usable: el aviso lo pone computeRed
    expect(red.ramales).toHaveLength(3);
    /* Todas las filas R presentes con sus ids estables (r3 conecta a mitad del tronco → 1.º). */
    expect(red.ramales.map((r) => r.id)).toEqual(['p1|r3', 'p1|r2', 'p1|r1']);
    /* Sin montante no hay bajada ni codos de llegada: Lr = L dibujada y c90 = 0. */
    expect(Number(red.ramales[0].Lr)).toBeCloseTo(26.07, 6);
    expect(Number(red.ramales[0].c90)).toBe(0);
    expect(estado.montantes).toEqual([]); // nada inventado
    const msgs = avisos.map((a) => a.msg).join('\n');
    expect(msgs).not.toContain('no se exporta');
    expect(msgs).not.toContain('Ningún montante conectado');
  });

  it('(a2) montante dibujado pero sin trazo que lo toque: la red también se exporta, sin aviso', () => {
    const doc = docP1();
    doc.bajantes = [montanteRci({ x: 500, y: 500 })]; // lejos de cualquier trazo
    const { estado, avisos } = extraerGris(pisosEjemplo(doc));
    expect(estado.redes['p1'].ramales).toHaveLength(3);
    expect(estado.redes['p1'].raiz).toBe('');
    expect(avisos).toEqual([]);
  });

  it('(b) ramal con ramalFinalDerivacion: su fila sale con c90 ≥ 1, tee ≥ 1 y derivFinal true', () => {
    const doc = docP1();
    /* Ramal colgado a mitad del tronco (1,0), 1 rociador y SIN accesorios dibujados. */
    doc.ramales!.push({
      ...ramalRci(
        'r9',
        [
          [1, -2],
          [1, 0],
        ],
        2,
        1,
      ),
      ramalFinalDerivacion: true,
    });
    const { estado } = extraerGris(pisosEjemplo(doc));
    const fila = estado.redes['p1'].ramales.find((r) => r.id === 'p1|r9');
    expect(fila).toBeTruthy();
    expect(fila?.derivFinal).toBe(true);
    expect(Number(fila?.c90)).toBeGreaterThanOrEqual(1);
    expect(Number(fila?.tee)).toBeGreaterThanOrEqual(1);
    /* Sin flag el mismo dibujo NO garantiza nada: c90 vuelve a lo dibujado (0). */
    const docSin = docP1();
    docSin.ramales!.push(
      ramalRci(
        'r9',
        [
          [1, -2],
          [1, 0],
        ],
        2,
        1,
      ),
    );
    const sin = extraerGris(pisosEjemplo(docSin)).estado.redes['p1'].ramales.find(
      (r) => r.id === 'p1|r9',
    );
    expect(sin?.derivFinal).toBeFalsy();
    expect(Number(sin?.c90)).toBe(0);
  });

  it('(c) al quitar el flag y re-extraer, la fila vuelve a sus accesorios dibujados', () => {
    const conFlag = docP1();
    conFlag.ramales!.push({
      ...ramalRci(
        'r9',
        [
          [1, -2],
          [1, 0],
        ],
        2,
        1,
      ),
      ramalFinalDerivacion: true,
    });
    const antes = extraerGris(pisosEjemplo(conFlag)).estado.redes['p1'].ramales.find(
      (r) => r.id === 'p1|r9',
    );
    expect(antes?.derivFinal).toBe(true);
    expect(Number(antes?.c90)).toBe(1); // garantizado por el flag (no había codo dibujado)

    const sinFlag = docP1();
    sinFlag.ramales!.push(
      ramalRci(
        'r9',
        [
          [1, -2],
          [1, 0],
        ],
        2,
        1,
      ),
    );
    const despues = extraerGris(pisosEjemplo(sinFlag)).estado.redes['p1'].ramales.find(
      (r) => r.id === 'p1|r9',
    );
    expect(despues?.derivFinal).toBeFalsy();
    /* Sin flag manda el dibujo: cero codos 90° dibujados → cero en la fila. La tee auto por
     * giro (regla de auto-tee) es independiente del flag y no se toca aquí. */
    expect(Number(despues?.c90)).toBe(0);
  });
});

describe('tee de salida a rociador: de paso, NO cuenta como tee del brazo', () => {
  /** Tronco corto (derivación en la punta x=5) + un brazo vertical colgado en A(0,0). */
  function docBrazo(brazo: RawElement): DrawingData {
    return {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [5, 0],
          ],
          totalL: 5,
        },
        brazo,
      ],
      bajantes: [montanteRci({ x: 5, y: 0 })],
    };
  }
  const extraer = (doc: DrawingData) =>
    extraerGris(pisosEjemplo(doc)).estado.redes['p1'].ramales.find((r) => r.id === 'p1|rb');

  it('una tee en un vértice que lleva rociador es de paso: la fila solo cuenta la del giro', () => {
    /* Tee dibujada en el vértice 0 (accMed) donde TAMBIÉN cuelga el rociador (extreme). */
    const fila = extraer(
      docBrazo(
        ramalRci(
          'rb',
          [
            [0, -3],
            [0, 0],
          ],
          3,
          1,
          { accMed: { accMed0: 'tee' }, accesorioInicio: 'rociador#1' },
        ),
      ),
    );
    /* Sin la regla serían 2 (tee de paso + auto por giro de 90°): la de paso NO suma. */
    expect(Number(fila?.tee)).toBe(1);
  });

  it('una tee en un vértice SIN rociador sí cuenta, además de la auto por giro', () => {
    const fila = extraer(
      docBrazo(
        ramalRci(
          'rb',
          [
            [0, -3],
            [0, -1.5],
            [0, 0],
          ],
          3,
          1,
          { accMed: { accMed0: 'rociador#1', accMed1: 'tee' } },
        ),
      ),
    );
    expect(Number(fila?.tee)).toBe(2); // la tee del vértice 1 + la auto del giro en el nudo
  });

  it('la tee donde ENTREGA (nudo con, vértice de conexión) cuenta y apaga la auto', () => {
    const fila = extraer(
      docBrazo(
        ramalRci(
          'rb',
          [
            [0, -3],
            [0, 0],
          ],
          3,
          1,
          { accMed: { accMed0: 'rociador#1' }, accesorioFin: 'tee' },
        ),
      ),
    );
    expect(Number(fila?.tee)).toBe(1); // la tee de entrega; sin duplicar la auto
  });
});

describe('ids de piezas del tronco estables al recalcular', () => {
  it('extraer 2 veces el mismo dibujo → mismos ids de tramos (con nudo y con conector)', () => {
    const idsDe = (doc: DrawingData): string[] =>
      extraerRedDePiso({ planId: 'p1', label: 'P1', doc }, 5.3, []).red?.tramos.map(
        (t) => `${t.id}:${t.de}-${t.a}`,
      ) || [];
    const base = idsDe(docP1());
    expect(base).toEqual(idsDe(docP1()));
    expect(base).toEqual(['p1|t1:A-B', 'p1|t2:B-C']);

    /* Conector a mitad del tronco: el nudo NUEVO corta el trazo t1 en dos piezas (t1 y t1#2)
       y el sufijo sale de la POSICIÓN del corte, no de un contador de enumeración. */
    const conCorte = docP1();
    conCorte.ramales!.push({
      id: 'c1',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [2, -2],
        [2, 0],
      ],
      totalL: 2,
    });
    const conCorteIds = idsDe(conCorte);
    expect(conCorteIds).toEqual(idsDe(conCorte));
    /* El conector c1 también sale como fila T, orientado HACIA la derivación (D-B: D queda
       más lejos de la raíz que B; el orden dibujado no manda el sentido del flujo). */
    expect(conCorteIds).toEqual(['p1|t1:A-D', 'p1|t1#2:D-B', 'p1|t2:B-C', 'p1|c1:D-B']);
  });
});

describe('accesorios del tronco sin doble conteo', () => {
  it('un codo de esquina estampado en AMBOS trazos del quiebre cuenta UNA vez en la fila T', () => {
    /* Tronco en L dibujado como dos trazos (el motor estampa codo90rc en ambos extremos del
       quiebre): la fila T del recorrido debe ver UN codo, no dos. */
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [2, 0],
          ],
          totalL: 2,
          accesorioFin: 'codo90rc', // el quiebre visto desde t1
        },
        {
          id: 't2',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [2, 0],
            [2, 3],
          ],
          totalL: 3,
          accesorioInicio: 'codo90rc', // el MISMO quiebre visto desde t2
        },
        ramalRci(
          'r1',
          [
            [0, -4],
            [0, 0],
          ],
          4,
          1,
        ),
      ],
      bajantes: [montanteRci({ x: 2, y: 3 })],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const fila = estado.redes['p1'].tramos[0];
    expect(fila.id).toBe('p1|t1');
    /* 1 codo del quiebre (sin dedupe serían 2) + los 2 codos de la bajada de llegada. */
    expect(Number(fila.c90)).toBe(3);
  });
});

describe('Inicio/Final digitados en Datos del tramo', () => {
  it('el flujo físico sale de la conexión aunque el ramal se haya dibujado en sentido contrario', () => {
    const doc = docP1();
    const leer = () => extraerRedDePiso({ planId: 'p1', label: 'P1', doc }, 5.3, []);
    expect(leer().flujoDesdeFin?.get('r3')).toBe(true);
    doc.ramales!.find((r) => r.id === 'r3')!.pts!.reverse();
    expect(leer().flujoDesdeFin?.get('r3')).toBe(false);
  });
  it('el FIN digitado manda en la columna Fin de Ramales del piso', () => {
    const doc = docP1();
    const r3 = doc.ramales!.find((r) => r.id === 'r3') as RawElement;
    r3.fin = 'zona z';
    r3.accesorioFin = 'rociadorNF#4';
    r3.ini = 'A';
    const { estado } = extraerGris(pisosEjemplo(doc));
    const fila = estado.redes['p1'].ramales.find((r) => r.id === 'p1|r3');
    expect(fila?.finDibujo).toBe('ZONA Z');
    expect(fila?.con).toBe('B'); // la clave hidráulica no cambia: el texto no la sustituye
    expect(fila?.iniDibujo).toBe('A');
    /* Pero el registro marca el nudo B como DEFINIDO con ese nombre propio (lo que la
     * tabla Nudos muestra); la derivación C y el nudo A quedan sin definir (def=false). */
    const regs = estado.redes['p1'].nodos || {};
    expect(regs['B']).toMatchObject({ def: true, nombre: 'ZONA Z' });
    expect(regs['A']).toMatchObject({ def: false });
    expect(regs['C']).toMatchObject({ def: false });
  });

  it('un Final que solo repite la etiqueta del rociador («Rociador #1») se muestra como ROC-N', () => {
    const doc = docP1();
    const r3 = doc.ramales!.find((r) => r.id === 'r3') as RawElement;
    r3.fin = 'Rociador #1';
    r3.accesorioFin = 'rociadorNF#4';
    const fila = extraerGris(pisosEjemplo(doc)).estado.redes.p1.ramales.find(
      (r) => r.id === 'p1|r3',
    );
    expect(fila).toMatchObject({ finDibujo: 'ROC-4', con: 'B' });
  });

  it('sin texto digitado conserva la letra de nudo automática', () => {
    const { estado } = extraerGris(pisosEjemplo());
    const fila = estado.redes['p1'].ramales.find((r) => r.id === 'p1|r3');
    expect(fila?.con).toMatch(/^[A-Z]$/);
    expect(fila?.iniDibujo).toBe('');
  });

  it('sin Final usa ROC-N del extremo aunque ese rociador no fluya', () => {
    const doc = docP1();
    const r3 = doc.ramales!.find((r) => r.id === 'r3')!;
    r3.accesorioFin = 'rociadorNF#4';
    const fila = extraerGris(pisosEjemplo(doc)).estado.redes.p1.ramales.find(
      (r) => r.id === 'p1|r3',
    );
    expect(fila).toMatchObject({ finDibujo: 'ROC-4', con: 'B' });
  });
});

describe('R-04 · dos nudos con el mismo nombre y puntos distintos no comparten clave', () => {
  it('el «B» remoto del tronco y otro «B» suelto lejano reciben claves distintas', () => {
    const doc: DrawingData = {
      ramales: [
        {
          id: 't1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [5.79, 0],
            [100, 0],
          ],
          totalL: 94.21,
          fin: 'B',
        },
        {
          id: 'host',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [500, 500],
            [600, 500],
          ],
          totalL: 100,
        },
        {
          id: 'v1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [550, 500],
            [550, 520],
          ],
          totalL: 20,
          ini: 'B',
        },
      ],
      bajantes: [montanteRci()],
    };
    const red = extraerGris(pisosEjemplo(doc)).estado.redes.p1;
    // El tronco conserva su clave B; el suelto lejano NO usa B (usa una clave automática).
    expect(red.tramos[0].de).toBe('B');
    const sueltos = red.ramales.filter((r) =>
      ['p1|host', 'p1|host#2', 'p1|v1'].includes(String(r.id)),
    );
    expect(sueltos.length).toBeGreaterThan(0);
    for (const r of sueltos) expect(r.con).not.toBe('B');
    // Y el registro de nudos conserva el nombre del suelto bajo su propia clave.
    const nombres = Object.entries(red.nodos || {})
      .filter(([, n]) => (n as { nombre?: string }).nombre === 'B')
      .map(([k]) => k);
    expect(nombres).toHaveLength(1);
    expect(nombres[0]).not.toBe('B');
  });
});
