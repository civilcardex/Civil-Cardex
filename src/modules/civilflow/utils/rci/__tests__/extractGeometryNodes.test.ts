/**
 * Tests de geometría y nudos del extractor RCI (Red Contra Incendio): aquí quedan la
 * integración del plano real PHARMASAN y los casos transversales que no encajan en una
 * sola familia. El tronco vive en extractGeometryTrunk.test.ts, los accesorios en
 * extractGeometryAccessories.test.ts, las conexiones partidas en
 * extractGeometrySplits.test.ts y los homónimos con la corrección de extremos en
 * extractGeometryConnections.test.ts; los constructores compartidos están en
 * extractGeometryFixtures.ts. Nombres de caso y aserciones: idénticos a los originales.
 */
import { describe, expect, it } from 'vitest';
import type { DrawingData } from '../../drawingSyncTypes.ts';
import { extraerGris } from '../extract.ts';
import { computeRed } from '../../../lib/rci/index.ts';
import { ejemploRows } from './rowsModelTestHelpers.ts';
import { docPharmasan } from './rciPharmasanFixture.ts';
import { docTeeRemoto } from './extractGeometryFixtures.ts';
import { docP1, montanteRci, pisosEjemplo, ramalRci } from './extractTestHelpers.ts';

describe('extraerGris — tramos entre nudos trazados a mano (conectores sin rociadores)', () => {
  it('GAB dibujado no fija la salida concreta: sin clase nace sin decidir; con claseSP nace propuesta', () => {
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
    /* Con montante/gabinete pero sin clase conocida: aún sin decidir (''), nunca una salida concreta. */
    expect(filaP1?.salida).toBe('');
    expect(estado.gabinetes).toBeUndefined();
    /* Con clase indicada al extraer, la propuesta centralizada sí llena la salida del piso. */
    const conClase = extraerGris(pisosEjemplo(doc), { claseSP: 'Clase III' }).estado;
    expect(
      conClase.pisos.rows.find((r) => String((r as { planId?: unknown }).planId) === 'p1')?.salida,
    ).toBe('2½" + 1½"');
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
});

describe('A-PIPE-2 · caracterización de aristas de conexión (oráculo = reconstrucción actual)', () => {
  /* Fija las salidas observables de CADA fuente de aristas (sección partida con nudoEntrada,
   * pieza de tronco sin extremo definido, tramo suelto entre definidos que NO alcanza la
   * raíz) ANTES de sustituir la reconstrucción desde filas por aristas producidas junto a
   * cada conexión: si una arista explícita faltara o cambiara de sentido, la promoción de
   * secciones sueltas u orientación de tramos cambiaría estos campos. */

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
