/**
 * Conexiones del extractor RCI (Red Contra Incendio): nudos homónimos con claves distintas
 * y corrección de extremos del ramal entero, incluidos los extremos digitados.
 * El tronco vive en extractGeometryTrunk.test.ts, los accesorios en
 * extractGeometryAccessories.test.ts y las conexiones partidas en extractGeometrySplits.test.ts;
 * la integración PHARMASAN queda en extractGeometryNodes.test.ts. Constructores en
 * extractGeometryFixtures.ts; nombres de caso y aserciones, sin cambios.
 */
import { describe, expect, it } from 'vitest';
import type { DrawingData, RawElement } from '../../drawingSyncTypes.ts';
import { extraerGris } from '../extract.ts';
import { extraerRedDePiso } from '../extractNetwork/pipeline.ts';
import { docP1, montanteRci, pisosEjemplo, ramalRci } from './extractTestHelpers.ts';
import { docH04 } from './extractGeometryFixtures.ts';

describe('extraerGris — tramos entre nudos trazados a mano (conectores sin rociadores)', () => {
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

describe('H-04 · conexión de ramal entero solo corregida con UN extremo definido', () => {
  /* Tronco vertical con montante arriba (x=20) y host horizontal en y=5 con rociador.
   * El target entra por el tronco en pos 2 (ini en el dibujo) y su fin apoya sobre el
   * cuerpo del host: la pasada de split fija con=clave del fin «B» y claveRemota deja el
   * nudo del ini «Q» en nudoEntrada. Las claves se derivan por `nodos.nombre`, sin fijar
   * letras automáticas. */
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
