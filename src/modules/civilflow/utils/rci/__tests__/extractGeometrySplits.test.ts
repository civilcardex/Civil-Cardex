/**
 * Conexiones partidas del extractor RCI (Red Contra Incendio): tees definidas y sin definir
 * entre trazos sueltos, secciones entre dos nudos definidos y la escalera B-C-D por
 * ramales partidos. El tronco vive en extractGeometryTrunk.test.ts, los accesorios en
 * extractGeometryAccessories.test.ts y los homónimos en extractGeometryConnections.test.ts;
 * la integración PHARMASAN queda en extractGeometryNodes.test.ts. Constructores en
 * extractGeometryFixtures.ts; nombres de caso y aserciones, sin cambios.
 */
import { describe, expect, it } from 'vitest';
import type { DrawingData } from '../../drawingSyncTypes.ts';
import { extraerGris } from '../extract.ts';
import { computeRed } from '../../../lib/rci/index.ts';
import { ramalRci, pisosEjemplo } from './extractTestHelpers.ts';
import { ejemploRows } from './rowsModelTestHelpers.ts';
import { docDosTees, docEscalera } from './extractGeometryFixtures.ts';

describe('extraerGris — tramos entre nudos trazados a mano (conectores sin rociadores)', () => {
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
});

describe('A-PIPE-1 · caracterización de la recopilación de contactos split (antes de extraer)', () => {
  /* Planta del caso «dos tees en un ramal»: red con montante (derivación A en (0,10)),
   * anfitrión horizontal 'inf' conectado a la red, y DOS puntas con nombre propio
   * (v1 ini='NTE1' en x=-10, v2 ini='NTE2' en x=10) apoyadas sobre su cuerpo. Fija la
   * salida completa entrada→salida: claves de los nudos split, nudos definidos,
   * secciones del anfitrión partido, conexión de cada punta y avisos. */
  it('dos tees definidas sobre un ramal conectado: claves en orden de punta, nudos rotulados y secciones del anfitrión', () => {
    const { estado, avisos } = extraerGris(pisosEjemplo(docDosTees()));
    const red = estado.redes.p1;
    /* Con montante: la derivación es 'A' y manda el nombre propio digitado ('A'). */
    expect(red.raiz).toBe('A');
    /* Nudos rotulados por el usuario en las puntas que llegan: claves automáticas
     * repartidas en el orden en que se recorren las puntas (v1 «NTE1» → B, v2 «NTE2» → C). */
    expect(red.nodos?.A).toMatchObject({ def: true, nombre: 'A' });
    expect(red.nodos?.B).toMatchObject({ def: true, nombre: 'NTE1' });
    expect(red.nodos?.C).toMatchObject({ def: true, nombre: 'NTE2' });
    expect(Object.keys(red.nodos || {})).toEqual(['A', 'B', 'C']);
    /* Cada punta con nombre conecta en la clave de SU tee. */
    expect(red.ramales.map((r) => [r.id, r.nombre, r.con])).toEqual([
      ['p1|sup', 'R1', 'A'],
      ['p1|inf#s0r', 'R2', 'C'],
      ['p1|inf#s2r', 'R3', 'A'],
      ['p1|v1', 'R4', 'B'],
      ['p1|v2', 'R5', 'C'],
      ['p1|vert', 'R6', 'A'],
    ]);
    /* El anfitrión partido encadena C→B (tramo intermedio sin rociadores) y la sección
     * inferior entra desde B hasta la conexión original A. */
    const seccionInf = red.ramales.find((r) => r.id === 'p1|inf#s2r')!;
    expect(seccionInf.nudoEntrada).toBe('B');
    expect(red.tramos.map((t) => [t.id, t.nombre, t.de, t.a])).toEqual([
      ['p1|inf#s1t', 'T1', 'C', 'B'],
    ]);
    expect(Number(red.tramos[0].L)).toBeCloseTo(20, 6);
    /* Ningún aviso: ambas puntas tocan la red por su tee definida. */
    expect(avisos).toEqual([]);
  });

  it('dos pisos con los mismos códigos (trazo, montante y nudos «NTE1»/«NTE2» repetidos): claves por piso independientes e idénticas', () => {
    const { estado, avisos } = extraerGris([
      { planId: 'p1', label: 'P1', npt: 0, doc: docDosTees() },
      { planId: 'p2', label: 'P2', npt: 6.1, doc: docDosTees() },
    ]);
    expect(Object.keys(estado.redes)).toEqual(['p1', 'p2']);
    /* El generador de claves nace por piso: el segundo piso repite B/C sin saltar letras
     * ni contaminar el primero, y los ids llevan el prefijo de SU planId. */
    expect(estado.redes.p2.nodos).toEqual(estado.redes.p1.nodos);
    expect(estado.redes.p2.raiz).toBe(estado.redes.p1.raiz);
    expect(estado.redes.p2.ramales.map((r) => String(r.id).replace(/^p2\|/, 'p1|'))).toEqual(
      estado.redes.p1.ramales.map((r) => String(r.id)),
    );
    expect(
      estado.redes.p2.tramos.map((t) => [String(t.id).replace(/^p2\|/, 'p1|'), t.de, t.a]),
    ).toEqual(estado.redes.p1.tramos.map((t) => [String(t.id), t.de, t.a]));
    /* El mismo código de montante en dos pisos no se fusiona: una fila por plan. */
    expect(estado.montantes.map((m) => [m.id, m.nombre, m.pisos])).toEqual([
      ['p1|m1', 'MRCI1', [0]],
      ['p2|m1', 'MRCI1', [1]],
    ]);
    expect(avisos).toEqual([]);
  });
});

describe('escalera B→C→D: el flujo se propaga por ramales partidos en nudos definidos', () => {
  it('sin avisos de rama muerta en B/C/D: la cadena por ramales llega a la derivación', () => {
    const { estado } = extraerGris(pisosEjemplo(docEscalera()));
    const red = estado.redes.p1;
    const { R } = ejemploRows();
    const rd = computeRed(red, red.raiz || 'A', R.roc, {
      K: R.roc.K,
      Pmin: R.roc.Pmin,
      sistema: 'Húmedo',
      Vmax: 6,
      Pcomp: 175,
      PreqSP: 0,
      claseSP: 'Clase III',
      branches: {},
      hD: 2.5,
    });
    expect(rd.errs.some((e) => e.includes('no tiene salida'))).toBe(false);
    expect(rd.errs.some((e) => e.includes('no tiene un aporte'))).toBe(false);
  });

  it('variante NF: sin rociador fluyente entre B y C la cadena igual llega a la derivación', () => {
    const doc = docEscalera();
    const inf = doc.ramales!.find((r) => r.id === 'inf')!;
    (inf.accMed as Record<string, string>).accMed2 = 'rociadorNF#32';
    const { estado } = extraerGris(pisosEjemplo(doc));
    const red = estado.redes.p1;
    const { R } = ejemploRows();
    const rd = computeRed(red, red.raiz || 'A', R.roc, {
      K: R.roc.K,
      Pmin: R.roc.Pmin,
      sistema: 'Húmedo',
      Vmax: 6,
      Pcomp: 175,
      PreqSP: 0,
      claseSP: 'Clase III',
      branches: {},
      hD: 2.5,
    });
    expect(rd.errs).toEqual([]);
  });
});
