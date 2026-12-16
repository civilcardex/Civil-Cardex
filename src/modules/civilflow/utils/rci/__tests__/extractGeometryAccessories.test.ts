/**
 * Accesorios del extractor RCI (Red Contra Incendio): codos del conector y del tronco,
 * conteo de rociadores dibujados y en flujo, posiciones del brazo y la tee de salida.
 * El tronco vive en extractGeometryTrunk.test.ts, las conexiones partidas en
 * extractGeometrySplits.test.ts y los homónimos en extractGeometryConnections.test.ts;
 * la integración PHARMASAN queda en extractGeometryNodes.test.ts. Constructores en
 * extractGeometryFixtures.ts; nombres de caso y aserciones, sin cambios.
 */
import { describe, expect, it } from 'vitest';
import type { DrawingData } from '../../drawingSyncTypes.ts';
import { extraerGris } from '../extract.ts';
import { brazoAccessories, filasTramos } from '../RCIRowsModel.ts';
import { docP1, montanteRci, pisosEjemplo, ramalRci } from './extractTestHelpers.ts';
import { docBrazo, docConector } from './extractGeometryFixtures.ts';

describe('extraerGris — tramos entre nudos trazados a mano (conectores sin rociadores)', () => {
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
});

describe('tee de salida a rociador: de paso, NO cuenta como tee del brazo', () => {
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
