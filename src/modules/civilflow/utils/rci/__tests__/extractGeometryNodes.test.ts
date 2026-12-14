/**
 * Tests de geometría y nudos del extractor RCI (Red Contra Incendio), separados de extract.test.ts por escenario
 * (T-EXTRACT): contactos y huecos de dibujo, claves de nudos rotulados, tees definidas,
 * secciones sueltas, aristas de conexión y conteo de accesorios del tronco.
 * Nombres de caso, fixtures y aserciones: idénticos a los del monolito; solo cambia el archivo.
 */
import { describe, expect, it } from 'vitest';
import {} from '../../../lib/rci/index.ts';
import type { DrawingData, RawElement } from '../../drawingSyncTypes.ts';
import { extraerGris } from '../extract.ts';
import { brazoAccessories, filasTramos } from '../RCIRowsModel.ts';
import { computeRed } from '../../../lib/rci/index.ts';
import { ejemploRows } from './rowsModelTestHelpers.ts';
import { docPharmasan } from './rciPharmasanFixture.ts';
import { extraerRedDePiso } from '../extractNetwork/pipeline.ts';
import { docP1, montanteRci, pisosEjemplo, ramalRci } from './extractTestHelpers.ts';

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

  it('conector con codo 90° MARCADO en el dibujo: su fila T lo trae y la Leq calcula', () => {
    const doc = docConector([
      [0, -10],
      [1.935, -10],
      [3.87, -10],
    ]);
    const conector = (doc.ramales || []).find((r) => r.id === 'c1')!;
    conector.accMed = { accMed1: 'codo90rc' };
    const gris = extraerGris(pisosEjemplo(doc)).estado.redes['p1'];
    const fila = filasTramos(gris, null, 5.3, 2.5).find((f) => f.id === 'p1|c1');
    /* Marca en el vértice interior (1) + esquina geométrica al doblar en B hacia el ramal
     * vertical (1): la detección geométrica del extremo también cuenta. */
    expect(fila?.c90).toBe(2);
    const res = brazoAccessories({ ...fila!, dnUsado: '4"', mat: 'Acero SCH 40' }, 'Húmedo');
    expect(res.partes).toContainEqual({ nombre: 'codo 90°', n: 2 });
    expect(res.total).toBeCloseTo(6.1, 6);
  });

  it('conector en L SIN marcas: los quiebres geométricos interiores cuentan como codo 90°', () => {
    const gris = extraerGris(
      pisosEjemplo(
        docConector([
          [0, -10],
          [0, -13.87],
          [3.87, -13.87],
          [3.87, -10],
        ]),
      ),
    ).estado.redes['p1'];
    const fila = filasTramos(gris, null, 5.3, 2.5).find((f) => f.id === 'p1|c1');
    expect(fila?.c90).toBe(2);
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

/** Planta común de A-PIPE-1 y A-PIPE-2: montante en (0,10), anfitrión 'inf' conectado a la red
 *  y punta intermedia v1 ('NTE1' en x=-10). Solo la ÚLTIMA punta cambia por escenario: llegan su
 *  id, las dos x de sus puntos y su `ini`. Ej: docConPuntaFinal('vrem', 20, 20, 'NREM'). */
function docConPuntaFinal(
  idFinal: string,
  xIniFinal: number,
  xFinFinal: number,
  iniFinal: string,
): DrawingData {
  return {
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
      ramalRci(
        'v1',
        [
          [-10, -10],
          [-10, -30],
        ],
        20,
        2,
        { ini: 'NTE1' },
      ),
      ramalRci(
        idFinal,
        [
          [xIniFinal, -10],
          [xFinFinal, -30],
        ],
        20,
        2,
        { ini: iniFinal },
      ),
    ],
    bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 0, y: 10 }],
  };
}

describe('A-PIPE-1 · caracterización de la recopilación de contactos split (antes de extraer)', () => {
  /* Planta del caso «dos tees en un ramal»: red con montante (derivación A en (0,10)),
   * anfitrión horizontal 'inf' conectado a la red, y DOS puntas con nombre propio
   * (v1 ini='NTE1' en x=-10, v2 ini='NTE2' en x=10) apoyadas sobre su cuerpo. Fija la
   * salida completa entrada→salida: claves de los nudos split, nudos definidos,
   * secciones del anfitrión partido, conexión de cada punta y avisos. */
  function docDosTees(): DrawingData {
    return docConPuntaFinal('v2', 10, 10, 'NTE2');
  }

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

describe('A-PIPE-2 · caracterización de aristas de conexión (oráculo = reconstrucción actual)', () => {
  /* Fija las salidas observables de CADA fuente de aristas (sección partida con nudoEntrada,
   * pieza de tronco sin extremo definido, tramo suelto entre definidos que NO alcanza la
   * raíz) ANTES de sustituir la reconstrucción desde filas por aristas producidas junto a
   * cada conexión: si una arista explícita faltara o cambiara de sentido, la promoción de
   * secciones sueltas u orientación de tramos cambiaría estos campos. */
  function docTeeRemoto(): DrawingData {
    return docConPuntaFinal('vrem', 20, 20, 'NREM');
  }

  it('tee en el extremo remoto del anfitrión (con otra intermedia): la cadena C→B→A no duplica arista directa', () => {
    const { estado, avisos } = extraerGris(pisosEjemplo(docTeeRemoto()));
    const red = estado.redes.p1;
    expect(red.raiz).toBe('A');
    /* Claves en orden de punta: la intermedia «NTE1» → B, la remota «NREM» → C. */
    expect(red.nodos?.B).toMatchObject({ def: true, nombre: 'NTE1' });
    expect(red.nodos?.C).toMatchObject({ def: true, nombre: 'NREM' });
    expect(red.ramales.map((r) => [r.id, r.nombre, r.con])).toEqual([
      ['p1|sup', 'R1', 'A'],
      ['p1|inf#s2r', 'R2', 'A'],
      ['p1|v1', 'R3', 'B'],
      ['p1|vrem', 'R4', 'C'],
      ['p1|vert', 'R5', 'A'],
    ]);
    /* La sección inferior del anfitrión entra desde B hasta la conexión original A. */
    expect(red.ramales.find((r) => r.id === 'p1|inf#s2r')!.nudoEntrada).toBe('B');
    /* Cadena del anfitrión: C→B (sección intermedia T) y B→A (sección R #s2r con
     * nudoEntrada=B): C ya alcanza A por la cadena, sin arista directa duplicada. */
    expect(red.tramos.map((t) => [t.id, t.nombre, t.de, t.a])).toEqual([
      ['p1|inf#s1t', 'T1', 'C', 'B'],
    ]);
    expect(avisos).toEqual([]);
  });

  it('tronco sin ningún nudo ni nombre remoto: la pieza sale como fila R (dib 0) conectada en la derivación', () => {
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
      ],
      bajantes: [montanteRci()],
    };
    const { estado, avisos } = extraerGris(pisosEjemplo(doc));
    const red = estado.redes.p1;
    /* Sin nudos intermedios la derivación es la primera letra. */
    expect(red.raiz).toBe('A');
    expect(red.tramos).toEqual([]);
    const pieza = red.ramales.find((r) => r.id === 'p1|t1');
    expect(pieza).toBeTruthy();
    expect(pieza!.dib).toBe(0);
    expect(pieza!.con).toBe('A');
    expect(pieza!.de).toBeUndefined();
    expect(pieza!.a).toBeUndefined();
    expect(avisos).toEqual([]);
  });

  it('tramo suelto entre definidos que NO alcanza la raíz: conserva sinConexion y su orden dibujado', () => {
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
          'r1',
          [
            [0, -10],
            [0, 0],
          ],
          10,
          2,
        ),
        {
          id: 'hSuelto',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [-40, -40],
            [40, -40],
          ],
          totalL: 80,
          label: 'SUEL',
        },
        ramalRci(
          'v1',
          [
            [-10, -60],
            [-10, -40],
          ],
          20,
          1,
          { fin: 'PUNTO1' },
        ),
        ramalRci(
          'v2',
          [
            [10, -60],
            [10, -40],
          ],
          20,
          1,
          { fin: 'PUNTO2' },
        ),
      ],
      bajantes: [montanteRci()],
    };
    const { estado } = extraerGris(pisosEjemplo(doc));
    const red = estado.redes.p1;
    const central = red.tramos.find((t) => t.id === 'p1|hSuelto#s1t');
    expect(central).toBeTruthy();
    /* Sin camino a la raíz: la promoción NO lo adopta ni lo voltea (de→a del dibujo). */
    expect(central!.sinConexion).toBe(true);
    expect([central!.de, central!.a]).toEqual(['PUNTO1', 'PUNTO2']);
    expect(red.nodos?.PUNTO1).toMatchObject({ def: true, nombre: 'PUNTO1' });
    expect(red.nodos?.PUNTO2).toMatchObject({ def: true, nombre: 'PUNTO2' });
    /* Las secciones R de extremo de ese trazo (dib 0) no sobreviven al dedup frente a su
     * sección T central: ningún ramal lleva su id de sección. */
    expect(red.ramales.filter((r) => String(r.id).startsWith('p1|hSuelto'))).toEqual([]);
  });
});

describe('escalera B→C→D: el flujo se propaga por ramales partidos en nudos definidos', () => {
  /* Ped. usuario: el tramo B→C depende de los ramales que vienen de arriba/izquierda y el flujo
   * debe propagarse B→C→D sin tramos directos inventados. Anfitrión horizontal con rociador
   * ENTRE B y C, puntas digitadas en B y C sobre su cuerpo, y punta en D al final del anfitrión. */
  function docEscalera(): DrawingData {
    return {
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
          label: 'RRCI2',
          pts: [
            [-20, -10],
            [-10, -10],
            [0, -10],
            [10, -10],
            [20, -10],
          ],
          totalL: 40,
          accMed: { accMed0: 'rociador', accMed2: 'rociador', accMed4: 'rociador' },
        },
        ramalRci(
          'v1',
          [
            [-10, -10],
            [-10, -30],
          ],
          20,
          2,
          { ini: 'B' },
        ),
        ramalRci(
          'v2',
          [
            [10, -10],
            [10, -30],
          ],
          20,
          2,
          { ini: 'C' },
        ),
        ramalRci(
          'v3',
          [
            [20, -10],
            [20, -30],
          ],
          20,
          2,
          { ini: 'D' },
        ),
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 0, y: 10 }],
    };
  }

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
describe('H-04 · conexión de ramal entero solo corregida con UN extremo definido', () => {
  /* Tronco vertical con montante arriba (x=20) y host horizontal en y=5 con rociador.
   * El target entra por el tronco en pos 2 (ini en el dibujo) y su fin apoya sobre el
   * cuerpo del host: la pasada de split fija con=clave del fin «B» y claveRemota deja el
   * nudo del ini «Q» en nudoEntrada. Las claves se derivan por `nodos.nombre`, sin fijar
   * letras automáticas. */
  const docH04 = (
    extra: Partial<RawElement>,
    pts: number[][] = [
      [20, 2],
      [10, 2],
      [10, 5],
    ],
    totalL = 13,
  ): DrawingData => ({
    ramales: [
      {
        id: 'tronco',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [20, 0],
          [20, 10],
        ],
        totalL: 10,
      },
      ramalRci(
        'host',
        [
          [0, 5],
          [20, 5],
        ],
        20,
        1,
      ),
      ramalRci('target', pts, totalL, 1, extra),
    ],
    bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 20, y: 10 }],
  });
  const leerTarget = (doc: DrawingData) => {
    const red = extraerGris(pisosEjemplo(doc)).estado.redes['p1'];
    const fila = red.ramales.find((r) => r.id === 'p1|target');
    expect(fila).toBeTruthy();
    return { red, fila: fila! };
  };
  const claveDeNombre = (
    nodos: Record<string, { nombre?: string }> | undefined,
    nombre: string,
  ): string => {
    const claves = Object.entries(nodos || {})
      .filter(([, n]) => n.nombre === nombre)
      .map(([k]) => k);
    expect(claves).toHaveLength(1);
    return claves[0];
  };

  it('H-04 (definido/∅): con es el único extremo resuelto y nudoEntrada queda fuera', () => {
    const { red, fila } = leerTarget(docH04({ ini: 'Q' }));
    expect(fila.con).toBe(claveDeNombre(red.nodos, 'Q'));
    expect(fila.nudoEntrada).toBeUndefined();
  });

  it('H-04 (∅/definido): con es el único extremo resuelto y nudoEntrada queda fuera', () => {
    const { red, fila } = leerTarget(docH04({ fin: 'B' }));
    expect(fila.con).toBe(claveDeNombre(red.nodos, 'B'));
    expect(fila.nudoEntrada).toBeUndefined();
  });

  it('H-04 (definido/definido igual): ambos extremos en el mismo nudo conservan con', () => {
    /* Idas y vuelta al mismo punto del tronco: ini y fin resuelven a la misma clave «Q». */
    const { red, fila } = leerTarget(
      docH04(
        { ini: 'Q', fin: 'Q' },
        [
          [20, 2],
          [10, 2],
          [20, 2],
        ],
        20,
      ),
    );
    expect(fila.con).toBe(claveDeNombre(red.nodos, 'Q'));
    expect(fila.nudoEntrada).toBeUndefined();
  });

  it('H-04 (definido/definido distinto): no pisa con ni nudoEntrada ya resueltos', () => {
    /* Antes del bloque: con=clave «B» (split sobre el host) y nudoEntrada=clave «Q»
     * (ini sobre el tronco). Pisando con con la ini, el eslabón perdía el extremo «B». */
    const { red, fila } = leerTarget(docH04({ ini: 'Q', fin: 'B' }));
    expect(fila.con).toBe(claveDeNombre(red.nodos, 'B'));
    expect(fila.nudoEntrada).toBe(claveDeNombre(red.nodos, 'Q'));
  });

  it('H-04 (definido/definido distinto, puntos invertidos): mismos finales al revés', () => {
    const { red, fila } = leerTarget(
      docH04({ ini: 'B', fin: 'Q' }, [
        [10, 5],
        [10, 2],
        [20, 2],
      ]),
    );
    expect(fila.con).toBe(claveDeNombre(red.nodos, 'B'));
    expect(fila.nudoEntrada).toBe(claveDeNombre(red.nodos, 'Q'));
  });

  it('claveRemota: dos nudos «B» en el tronco — manda el cercano al extremo remoto', () => {
    /* r3 nombra «B» el nudo de pos 3 y el fin del target nombra «B» el de pos 7: por nombre
     * solo, claveRemota tomaba el primer «B» (pos 3, igual a con → sin nudoEntrada); por
     * distancia debe tomar el de pos 7, que es donde apoya el extremo remoto del target. */
    const doc: DrawingData = {
      ramales: [
        {
          id: 'tronco',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [20, 0],
            [20, 10],
          ],
          totalL: 10,
        },
        ramalRci(
          'r3',
          [
            [10, 3],
            [20, 3],
          ],
          10,
          1,
          { fin: 'B' },
        ),
        ramalRci(
          'r7',
          [
            [10, 7],
            [20, 7],
          ],
          10,
          1,
        ),
        ramalRci(
          'target',
          [
            [20, 3],
            [24, 3],
            [24, 7],
            [20, 7],
          ],
          12,
          1,
          { fin: 'B' },
        ),
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 20, y: 10 }],
    };
    const red = extraerGris(pisosEjemplo(doc)).estado.redes['p1'];
    const filaR3 = red.ramales.find((r) => r.id === 'p1|r3');
    const filaR7 = red.ramales.find((r) => r.id === 'p1|r7');
    const fila = red.ramales.find((r) => r.id === 'p1|target');
    expect(filaR3).toBeTruthy();
    expect(filaR7).toBeTruthy();
    expect(fila).toBeTruthy();
    expect(fila!.con).toBe(filaR3!.con);
    expect(fila!.nudoEntrada).toBe(filaR7!.con);
    expect(fila!.nudoEntrada).not.toBe(filaR3!.con);
  });
});

describe('plano real PHARMASAN: la cadena A-B-C-D por ramales llega a la derivación', () => {
  it('sin avisos de rama muerta ni de aporte faltante en B/C/D', () => {
    const { estado } = extraerGris(pisosEjemplo(docPharmasan()));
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
    /* El nudo definido «C» del dibujo existe con clave propia (no es la raíz automática):
     * antes su clave no entraba al registro y la opción «C» del desplegable era la raíz. */
    const nodoC = Object.entries(red.nodos || {}).find(([, n]) => n.nombre === 'C');
    expect(nodoC).toBeTruthy();
    expect(nodoC![0]).not.toBe(red.raiz);
    /* Orientación hacia la derivación fresca: ningún tramo sale de la raíz y cada tramo
     * apunta a un nudo más cercano a ella (BFS no dirigido sobre los propios tramos). */
    const raiz = red.raiz as string;
    const ady = new Map<string, string[]>();
    for (const t of red.tramos || []) {
      const de = String(t.de || '');
      const a = String(t.a || '');
      (ady.get(de) || ady.set(de, []).get(de)!).push(a);
      (ady.get(a) || ady.set(a, []).get(a)!).push(de);
    }
    const dist = new Map<string, number>([[raiz, 0]]);
    const cola = [raiz];
    while (cola.length) {
      const cur = cola.shift()!;
      for (const nb of ady.get(cur) || [])
        if (!dist.has(nb)) {
          dist.set(nb, dist.get(cur)! + 1);
          cola.push(nb);
        }
    }
    for (const t of red.tramos || []) {
      expect(String(t.de || '')).not.toBe(raiz);
      expect(dist.get(String(t.a || ''))!).toBeLessThan(dist.get(String(t.de || ''))!);
    }
  });
});
