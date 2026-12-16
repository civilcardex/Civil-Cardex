/**
 * Ramales sueltos y filas de ramales/tramos del modelo de filas RCI (Red Contra Incendio):
 * red sin conectar, aporte en nudo definido con equilibrio local, brazo por fórmula y
 * orden/Ø (diámetro) usado de las filas. Tolerancias ±0.05.
 */
import { describe, expect, it } from 'vitest';
import { extraerGris } from '../extract.ts';
import type { DrawingData, RawElement } from '../../drawingSyncTypes.ts';
import { filasRamales, filasTramos } from '../RCIRowsModel.ts';
import { filasDetalleNudo, filasNudos } from '../RCIRowsModel2.ts';
import { cerca } from './rowsModelTestHelpers.ts';
import { calcularRed, docTroncoColinealCon, docTroncoVertical20 } from './rowsModelNodeFixtures.ts';

describe('rowsModelLooseBranches · ramales sueltos y filas de ramales', () => {
  it('red sin conectar: sin piezas entre dos nudos definidos no hay Tramos; todo va a Ramales', () => {
    /* Montante presente pero ningún ramal lo toca y no hay nudos definidos: ninguna pieza
     * está entre dos nudos, así que Tramos sale vacío y tronco/huérfano/ramal suelto van
     * a Ramales del piso; el detalle trae los pasos del ramal con flujo igual. */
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
        {
          id: 'suelto',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [-50, -10],
            [-40, -10],
            [-40, 0],
          ],
          totalL: 20,
          accMed: { accMed0: 'rociador', accMed1: 'rociador' },
        },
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
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 5.79, y: 0 }],
    };
    const { estado } = extraerGris([{ planId: 'p1', label: 'P1', npt: 0, doc }]);
    const redP1 = estado.redes['p1'];
    const rd = calcularRed(redP1);
    const tramos = filasTramos(redP1, rd, 5.3, 2.5);
    expect(tramos).toEqual([]);
    const porId = (id: string) => redP1.ramales.find((r) => r.id === id)!;
    cerca(Number(porId('p1|t1').Lr), 8.59); // tronco: planta 5.79 + bajada 2.80 (llegada)
    expect(porId('p1|suelto').con).toBe('');
    cerca(Number(porId('p1|suelto').Lr), 20);
    cerca(Number(porId('p1|h1').Lr), 10);
    const nds = filasNudos(rd);
    expect(nds.length).toBeGreaterThanOrEqual(1);
    expect(nds[nds.length - 1].esRaiz).toBe(true);
    expect(nds[nds.length - 1].Preq).toBeNull();
    const det = filasDetalleNudo(rd);
    expect(det.map((d) => d.nombre)).toEqual(['R1']);
    expect(det[0].pasos).toHaveLength(2);
  });

  it('filasNudos: ramal suelto en nudo DEFINIDO aparece como aporte con equilibrio local', () => {
    /* Vertical con rociadores cuya punta apoya en el cuerpo de un horizontal suelto con
     * ini='N1' digitado: el extractor le asigna con='N1' y Nudos lo lista como aporte del
     * nudo N1 con su Q/P calculados y gobierna/Preq/Qtotal locales, aunque la red no
     * cierre al montante. Sin nombre propio no habría nudo (ver extract.test). */
    const roc = (id: string, pts: number[][], totalL: number, ini?: string): RawElement => ({
      id,
      net: 'rci',
      tipo: 'ramal',
      pts,
      totalL,
      ...(ini ? { ini } : {}),
      accMed: { accMed0: 'rociador', accMed1: 'rociador' },
    });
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
        roc(
          'host',
          [
            [-2000, 0],
            [2000, 0],
          ],
          40,
        ),
        roc(
          'vert',
          [
            [0, 3],
            [0, -1000],
          ],
          10.03,
          'N1',
        ),
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 10000, y: 0 }],
    };
    const { estado } = extraerGris([{ planId: 'p1', label: 'P1', npt: 0, doc }]);
    const redP1 = estado.redes['p1'];
    const rd = calcularRed(redP1);
    const nds = filasNudos(rd, redP1.nodos);
    const b = nds.find((n) => n.nudo === 'N1')!;
    expect(b).toBeTruthy();
    expect(b.alimenta.map((a) => a.nombre)).toEqual(['R2']);
    expect(b.alimenta[0].Q).toBeGreaterThan(0);
    expect(b.alimenta[0].P).toBeGreaterThan(0);
    expect(b.gobierna).toBe('R2');
    cerca(b.Preq, b.alimenta[0].P as number);
    cerca(b.Qtotal, b.alimenta[0].Q as number);
    expect(b.Pequilibrada).toBeNull();
  });

  it('brazo de resultados = Lr − (fluyen−1)·S (fórmula HTML v1.7.82, sin geometría dibujada)', () => {
    /* Ramal de 10 m con cabeza NF, uno que fluye a 3 m de la punta y otro NF a 6 m: con
     * fluyen=1 la fórmula da Lr entero (10 m), no la distancia dibujada al último que fluye.
     * Dibujados cuenta los 3 sembrados. */
    const doc = docTroncoColinealCon({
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
      accesorioInicio: 'rociadorNF#1',
      accMed: { accMed1: 'rociador#2', accMed2: 'rociadorNF#3' },
    });
    const { estado } = extraerGris([{ planId: 'p1', label: 'P1', npt: 0, doc }]);
    const redP1 = estado.redes['p1'];
    const rd = calcularRed(redP1);
    const f = filasRamales(redP1, rd).find((x) => x.id === 'p1|r1')!;
    expect(f.dib).toBe(3);
    expect(f.fluyen).toBe(1);
    cerca(f.brazo, 10);
    /* Rociadores n.º = rango DIBUJADO (ROC-1…3), no el del cálculo (sería solo «1»). */
    expect(f.rocIni).toBe(1);
    expect(f.rocFin).toBe(3);
  });

  it('lista de ramales ascendente por primer número de rociador (sin número al final)', () => {
    const fila = (id: string, rocDibIni?: number) =>
      ({
        id,
        nombre: id,
        con: 'A',
        dib: rocDibIni ? 2 : 0,
        fluDib: 0,
        dn: 'auto',
        Lr: 10,
        ...(rocDibIni ? { rocDibIni, rocDibFin: rocDibIni + 1 } : {}),
      }) as never;
    const red = {
      ramales: [fila('p1|RRCI10'), fila('p1|RRCI3', 12), fila('p1|RRCI1', 1), fila('p1|RRCI9')],
    } as never;
    const orden = filasRamales(red, null).map((f) => f.id);
    expect(orden).toEqual(['p1|RRCI1', 'p1|RRCI3', 'p1|RRCI9', 'p1|RRCI10']);
  });

  it('Ø usado: sin cálculo muestra el Ø ASIGNADO (no «auto»); con auto sigue vacío', () => {
    const red = {
      raiz: 'B',
      ramales: [
        { id: 'p1|a', nombre: 'RA', con: 'A', dn: '1/2"', Lr: 10 },
        { id: 'p1|b', nombre: 'RB', con: 'A', dn: 'auto', Lr: 10 },
      ],
      tramos: [
        { id: 'p1|t1', nombre: 'T1', de: 'A', a: 'B', dn: '2"', L: 3 },
        { id: 'p1|t2', nombre: 'T2', de: 'B', a: 'C', dn: 'auto', L: 3 },
      ],
    } as never;
    const rams = filasRamales(red, null);
    expect(rams.find((f) => f.id === 'p1|a')?.dnUsado).toBe('1/2"');
    expect(rams.find((f) => f.id === 'p1|b')?.dnUsado).toBeNull();
    const trams = filasTramos(red, null, 5.3, 2.5);
    expect(trams.find((f) => f.id === 'p1|t1')?.dnUsado).toBe('2"');
    expect(trams.find((f) => f.id === 'p1|t2')?.dnUsado).toBeNull();
  });

  it('filasTramos copia los accesorios del tramo (conteos, especiales y Leq adicional)', () => {
    const red = {
      raiz: 'B',
      ramales: [],
      tramos: [
        {
          id: 'p1|t1',
          nombre: 'T1',
          de: 'A',
          a: 'B',
          dn: '4"',
          mat: 'Acero SCH 40',
          L: 3,
          c90: 1,
          tee: 1,
          esp: 'DF',
          leqOtros: 2.5,
        },
      ],
    } as never;
    const f = filasTramos(red, null, 5.3, 2.5)[0];
    expect(f.c90).toBe(1);
    expect(f.tee).toBe(1);
    expect(f.esp).toBe('DF');
    expect(f.leqOtros).toBe(2.5);
  });

  it('brazo con fórmula HTML si el ramal se dibujó del extremo remoto hacia la intersección', () => {
    /* La cola (remota) queda en difusa lejana junto al paralelo superior y la cabeza apoya
     * a 0 sobre el anfitrión: entre difusas manda la más cercana (la cabeza); el brazo sale
     * de la fórmula Lr − (fluyen−1)·S = 7 − 4,3 = 2,70 m, no de la distancia dibujada. */
    const doc = docTroncoVertical20([
      {
        id: 'host1',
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
        id: 'host2',
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [0, 9],
          [20, 9],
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
        accMed: { accMed0: 'rociador', accMed1: 'rociador' },
      },
    ]);
    const { estado } = extraerGris([{ planId: 'p1', label: 'P1', npt: 0, doc }]);
    const redP1 = estado.redes['p1'];
    const rd = calcularRed(redP1);
    const f = filasRamales(redP1, rd).find((x) => x.id === 'p1|tip')!;
    expect(f.fluyen).toBe(2);
    cerca(f.brazo, 2.7);
  });
});
