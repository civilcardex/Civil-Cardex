/**
 * Tronco del extractor RCI (Red Contra Incendio): conectores entre nudos trazados a mano,
 * contactos con hueco de dibujo y piezas del tronco orientadas hacia la derivación.
 * Los accesorios viven en extractGeometryAccessories.test.ts, las conexiones partidas
 * en extractGeometrySplits.test.ts y los homónimos en extractGeometryConnections.test.ts;
 * la integración PHARMASAN queda en extractGeometryNodes.test.ts. Constructores en
 * extractGeometryFixtures.ts; nombres de caso y aserciones, sin cambios.
 */
import { describe, expect, it } from 'vitest';
import type { DrawingData } from '../../drawingSyncTypes.ts';
import { extraerGris } from '../extract.ts';
import { ramalRci, pisosEjemplo } from './extractTestHelpers.ts';
import { docConector } from './extractGeometryFixtures.ts';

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
