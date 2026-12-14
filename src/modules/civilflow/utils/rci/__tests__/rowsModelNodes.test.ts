/**
 * Nudos y detalle nudo a nudo del modelo de filas RCI (Red Contra Incendio), contra el
 * «ejemplo de verificación» del motor: si estos números se rompen, la tabla de nudos que
 * ve el diseñador se desvió del motor. Tolerancias ±0.05 (±0.5 en presiones grandes).
 * Escindido de rowsModel.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { computeRed, type Red } from '../../../lib/rci/index.ts';
import { extraerGris, mezclarOverrides } from '../extract.ts';
import type { DrawingData, RawElement } from '../../drawingSyncTypes.ts';
import { filasRamales, filasTramos } from '../RCIRowsModel.ts';
import { filasDetalleNudo, filasNudos } from '../RCIRowsModel2.ts';
import { montanteRci, ramalRci } from './extractTestHelpers.ts';
import { cerca, ejemploRows } from './rowsModelTestHelpers.ts';

const { R } = ejemploRows();

function calcularRed(redP1: Red) {
  return computeRed(redP1, redP1.raiz || 'A', R.roc, {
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
}

describe('rowsModelRci2 · nudos y detalle nudo a nudo', () => {
  it('encadena D con la derivación A por las tees de C y B', () => {
    const doc: DrawingData = {
      scaleM: 37.8,
      ramales: [
        ramalRci(
          'ba',
          [
            [100, 500],
            [100, 0],
          ],
          5,
          0,
          { ini: 'B', fin: 'A', dNominal: '2"' },
        ),
        ramalRci(
          'bc',
          [
            [1600, 500],
            [1000, 500],
            [100, 500],
          ],
          15,
          1,
          { fin: 'B', dNominal: '2"' },
        ),
        ramalRci(
          'cd',
          [
            [1000, 500],
            [1000, 1000],
            [1000, 1500],
          ],
          10,
          0,
          { ini: 'C', dNominal: '2"' },
        ),
        ramalRci(
          'rocD',
          [
            [400, 1000],
            [1000, 1000],
          ],
          6,
          1,
          { fin: 'D', dNominal: '2"' },
        ),
      ],
      bajantes: [montanteRci({ x: 100, y: 0 })],
    };
    const { estado } = extraerGris([{ planId: 'p1', label: 'P1', npt: 0, doc }]);
    const red = estado.redes.p1;
    const nombreDe = (clave: string) => red.nodos?.[clave]?.nombre || clave;
    const pares = red.tramos
      .filter((t) => !t.sinConexion)
      .map((t) => [nombreDe(String(t.de)), nombreDe(String(t.a))]);
    expect(pares).toEqual(
      expect.arrayContaining([
        ['D', 'C'],
        ['C', 'B'],
        ['B', 'A'],
      ]),
    );
    expect(Object.values(red.nodos || {}).filter((n) => n.nombre === 'C')).toHaveLength(1);

    const rd = computeRed(red, red.raiz!, R.roc, {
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
    expect(rd.avisos).toEqual([]);
    expect(rd.Nop).toBe(2);
    expect(rd.rt?.Q).toBeGreaterThan(0);
  });

  it('filasNudos: A 19.70, B 26.89 y la derivación C con 311.17 gpm @ 45.08 psi', () => {
    const nds = filasNudos(R.red!);
    expect(nds.map((n) => n.nudo)).toEqual(['A', 'B', 'C']);
    const a = nds[0];
    cerca(a.Preq, 19.7);
    expect(a.gobierna).toBe('R1');
    expect(a.esRaiz).toBe(false);
    expect(a.seAlimentaDe).toBe('B');
    expect(a.alimenta.map((x) => x.nombre)).toEqual(['R2', 'R1']);
    cerca(a.alimenta[0].Q, 87.87);
    cerca(a.alimenta[0].P, 13.84);
    cerca(a.alimenta[0].Qb!, 104.83);
    cerca(a.alimenta[1].Qb!, 87.87);
    cerca(nds[1].Preq, 26.89);
    expect(nds[1].gobierna).toBe('T1 (A → B)');
    const c = nds[2];
    expect(c.esRaiz).toBe(true);
    cerca(c.Preq, 45.08, 0.5);
    cerca(c.Qtotal, 311.17);
    cerca(c.Pequilibrada, 45.08, 0.5);
    expect(c.seAlimentaDe).toBe('Montante');
    expect(c.gobierna).toBe('T2 (B → C)');
  });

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

  it('filasNudos: las letras del registro del dibujo que el solver no creó también salen', () => {
    const rdMin = {
      root: 'A',
      nodes: {
        A: { nombre: 'A', inflows: [], solved: false },
      },
    } as unknown as Parameters<typeof filasNudos>[0];
    const nds = filasNudos(rdMin, { A: { z: '' }, B: { z: '' } });
    expect(nds.map((n) => n.nudo)).toEqual(['B', 'A']);
    expect(nds[0].Preq).toBeNull();
    expect(nds[0].alimenta).toEqual([]);
    expect(nds[1].esRaiz).toBe(true);
  });

  it('filasNudos: con marcas def solo salen los nudos DEFINIDOS, con su nombre propio', () => {
    /* Registro del extractor real: A (derivación automática) y C sin definir → ocultos;
     * B definido por el usuario como 'B1' → la fila se titula B1, no la clave B. */
    const rdMin = {
      root: 'A',
      nodes: {
        A: { nombre: 'A', inflows: [], solved: false },
        B: { nombre: 'B', inflows: [], solved: false },
        C: { nombre: 'C', inflows: [], solved: false },
      },
    } as unknown as Parameters<typeof filasNudos>[0];
    const nds = filasNudos(rdMin, {
      A: { z: '', def: false },
      B: { z: '', def: true, nombre: 'B1' },
      C: { z: '', def: false },
    });
    expect(nds.map((n) => n.nudo)).toEqual(['B1']);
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

  it('flujo UI completo: mezclar con estado viejo no resucita nudos no definidos y sí muestra aportes', () => {
    /* Tronco vertical sin rociadores con montante arriba; dos ramales llegan con fin
     * digitado ('B' abajo, 'D' arriba). El prev persistido trae nudos viejos de más
     * (E, C90C) y ninguna marca def: tras mezclar NO deben resucitar, y la tabla muestra
     * solo B y D con su ramal como aporte (la derivación automática queda oculta). */
    const doc: DrawingData = {
      ramales: [
        {
          id: 'tronco',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [0, 10],
          ],
          totalL: 10,
        },
        {
          id: 'rb',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [-6, 3],
            [0, 3],
          ],
          totalL: 6,
          fin: 'B',
          accMed: { accMed0: 'rociador' },
        },
        {
          id: 'rd2',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [-6, 7],
            [0, 7],
          ],
          totalL: 6,
          fin: 'D',
          accMed: { accMed0: 'rociador' },
        },
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 0, y: 10 }],
    };
    const gris = extraerGris([{ planId: 'p1', label: 'P1', npt: 0, doc }]);
    const prev = mezclarOverrides(gris, null).estado;
    const prevNodos = prev.redes['p1'].nodos as Record<string, { z: string }>;
    prevNodos['E'] = { z: '' };
    prevNodos['C90C'] = { z: '' };
    const mezclado = mezclarOverrides(
      extraerGris([{ planId: 'p1', label: 'P1', npt: 0, doc }]),
      prev,
    ).estado;
    const redP1 = mezclado.redes['p1'];
    expect(Object.keys(redP1.nodos || {})).not.toContain('E');
    expect(Object.keys(redP1.nodos || {})).not.toContain('C90C');
    const rd = calcularRed(redP1);
    const nds = filasNudos(rd, redP1.nodos);
    expect(nds.map((n) => n.nudo).sort()).toEqual(['B', 'D']);
    for (const f of nds) {
      expect(f.alimenta.length).toBeGreaterThan(0);
      expect(f.alimenta[0].P).toBeGreaterThan(0);
    }
  });

  it.each([false, true])(
    'una tee conserva la salida del anfitrión con rociador aguas abajo=%s',
    (rocAbajo) => {
      /* Tronco vertical con montante arriba; RRCI8 horizontal CON rociador llega al tronco
       * (clave automática A, derivación B — colisión con el nombre del usuario a propósito);
       * RRCI7 vertical con rociador apoya su punta fin='B' sobre el CUERPO de RRCI8 a mitad.
       * El anfitrión debe partirse en B: su tramo aguas arriba descarga en B, el de abajo es
       * T real B→A, RRCI7 conecta en B y la derivación cierra sin «ningún ramal llega». */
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
          {
            id: 'host',
            net: 'rci',
            tipo: 'ramal',
            pts: [
              [0, 5],
              [16, 5],
              [20, 5],
            ],
            totalL: 20,
            accMed: { accMed0: 'rociador', ...(rocAbajo ? { accMed1: 'rociador' } : {}) },
          },
          {
            id: 'tip',
            net: 'rci',
            tipo: 'ramal',
            pts: [
              [10, 9],
              [10, 5],
            ],
            totalL: 4,
            fin: 'B',
            accMed: { accMed0: 'rociador' },
          },
        ],
        bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 20, y: 10 }],
      };
      const { estado, avisos } = extraerGris([{ planId: 'p1', label: 'P1', npt: 0, doc }]);
      const redP1 = estado.redes['p1'];
      const claveB = Object.keys(redP1.nodos || {}).find(
        (k) => (redP1.nodos?.[k] as { nombre?: string } | undefined)?.nombre === 'B',
      )!;
      expect(claveB).toBeTruthy();
      expect(redP1.ramales.find((r) => r.id === 'p1|tip')?.con).toBe(claveB);
      const hostUp = redP1.ramales.find((r) => String(r.id).startsWith('p1|host'));
      expect(hostUp?.con).toBe(claveB);
      if (rocAbajo) {
        expect(redP1.ramales.find((r) => r.nudoEntrada === claveB)?.con).toBe('A');
      } else {
        expect(redP1.tramos.some((t) => t.de === claveB && t.a === 'A' && !t.sinConexion)).toBe(
          true,
        );
      }
      /* Y sin el aviso falso de «no tocan la red»: la punta definida SÍ quedó conectada. */
      expect(avisos.map((a) => a.msg).join('\n')).not.toContain('no tocan la red');
      const rd = calcularRed(redP1);
      expect(rd.rt?.solved).toBe(true);
      expect(rd.errs).toEqual([]);
      expect(rd.Nop).toBe(rocAbajo ? 3 : 2);
      if (rocAbajo) {
        const tramo = rd.tramos.find((t) => t.ramal);
        expect(tramo?.res?.Qend).toBeGreaterThan(rd.nodes[claveB].Q!);
        expect(tramo?.ramal?.rows?.reduce((total, row) => total + Number(row.L), 0)).toBeCloseTo(
          10,
        );
      }
      expect(rd.errs.join('\n')).not.toContain('ningún ramal llega');
      const nds = filasNudos(rd, redP1.nodos);
      const b = nds.find((n) => n.nudo === 'B')!;
      expect(b).toBeTruthy();
      const tip = redP1.ramales.find((r) => r.id === 'p1|tip');
      expect(b.alimenta.map((a) => a.nombre).sort()).toEqual([hostUp?.nombre, tip?.nombre].sort());
      expect(b.gobierna).not.toBe('—');
    },
  );

  it('«RRCI7 llega a B» extremo↔extremo: el editor parte el anfitrión en B y B recibe ambos ramales', () => {
    /* Como en el dibujo real: el horizontal está partido en dos trazos que se tocan en B
     * (izquierdo con ROC, derecho RRCI8 hacia el tronco); la vertical llega a B con
     * fin='B'. Ambos ramales de la izquierda conectan en la clave de B y el anfitrión
     * entero del derecho entra desde B (nudoEntrada) hacia su conexión, sin tramo
     * duplicado (H-18): la raíz cierra sin aviso y sin error R-02. */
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
        {
          id: 'left',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 5],
            [10, 5],
          ],
          totalL: 10,
          fin: 'B',
          accMed: { accMed0: 'rociador' },
        },
        {
          id: 'host',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [10, 5],
            [20, 5],
          ],
          totalL: 10,
          accMed: { accMed0: 'rociador' },
        },
        {
          id: 'tip',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [10, 9],
            [10, 5],
          ],
          totalL: 4,
          fin: 'B',
          accMed: { accMed0: 'rociador' },
        },
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 20, y: 10 }],
    };
    const { estado } = extraerGris([{ planId: 'p1', label: 'P1', npt: 0, doc }]);
    const redP1 = estado.redes['p1'];
    const claveB = Object.keys(redP1.nodos || {}).find(
      (k) => (redP1.nodos?.[k] as { nombre?: string } | undefined)?.nombre === 'B',
    )!;
    expect(claveB).toBeTruthy();
    expect(redP1.ramales.find((r) => String(r.id).startsWith('p1|left'))?.con).toBe(claveB);
    expect(redP1.ramales.find((r) => String(r.id).startsWith('p1|tip'))?.con).toBe(claveB);
    /* H-18: el anfitrión entero entra ya como R con nudoEntrada=claveB y con=A; NO debe
     * salir además el tramo #sendt claveB→A (arista duplicada → rechazo R-02 abajo). */
    const host = redP1.ramales.find((r) => String(r.id).startsWith('p1|host'));
    expect(host?.nudoEntrada).toBe(claveB);
    expect(host?.con).toBe('A');
    expect(redP1.tramos.some((t) => t.de === claveB && t.a === 'A')).toBe(false);
    const rd = calcularRed(redP1);
    expect(rd.rt?.solved).toBe(true);
    /* H-18: sin la arista duplicada B→origen NO debe aparecer el rechazo R-02 de
     * network («bifurca hacia caminos que vuelven a reunirse») ni ningún otro error:
     * la red extremo↔extremo cierra limpia, no solo «llega un ramal». */
    expect(rd.errs).toEqual([]);
    expect(rd.errs.join('\n')).not.toContain('ningún ramal llega');
    const nds = filasNudos(rd, redP1.nodos);
    const b = nds.find((n) => n.nudo === 'B')!;
    expect(b).toBeTruthy();
    expect(b.alimenta.length).toBeGreaterThanOrEqual(2);
  });

  it('brazo de resultados = distancia real desde el último rociador que fluye hasta la intersección', () => {
    /* Ramal de 10 m con cabeza NF, uno que fluye a 3 m de la punta (7 m de la intersección
     * en A) y otro NF a 6 m de la punta: el brazo (Resultados) debe ser 10 − 3 = 7,00 m
     * (del último que fluye a la intersección), no el aproximado L − (n−1)·S. Dibujados
     * cuenta los 3 sembrados. */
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
          accesorioInicio: 'rociadorNF#1',
          accMed: { accMed1: 'rociador#2', accMed2: 'rociadorNF#3' },
        },
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 5.79, y: 0 }],
    };
    const { estado } = extraerGris([{ planId: 'p1', label: 'P1', npt: 0, doc }]);
    const redP1 = estado.redes['p1'];
    const rd = calcularRed(redP1);
    const f = filasRamales(redP1, rd).find((x) => x.id === 'p1|r1')!;
    expect(f.dib).toBe(3);
    expect(f.fluyen).toBe(1);
    cerca(f.brazo, 7);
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

  it('nudo con ramal conectado SIN flujo: aparece como aporte (sin valores) y no gobierna', () => {
    /* Orig. usuario: «todos conectados pero la tabla vacía» — el ramal llega al nudo con
     * todos sus rociadores NF (fluyen 0): debe listarse como aporte con —, sin gobernar. */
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
            [0, 0],
          ],
          totalL: 10,
          accesorioInicio: 'rociadorNF#1',
          accMed: { accMed0: 'rociadorNF#2' },
        },
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 5.79, y: 0 }],
    };
    const { estado } = extraerGris([{ planId: 'p1', label: 'P1', npt: 0, doc }]);
    const redP1 = estado.redes['p1'];
    const rd = calcularRed(redP1);
    const nds = filasNudos(rd);
    const a = nds.find((n) => n.nudo === 'A')!;
    expect(a.alimenta.map((x) => x.nombre)).toContain('R1');
    const aporte = a.alimenta.find((x) => x.nombre === 'R1')!;
    expect(aporte.Q).toBeNull();
    expect(aporte.P).toBeNull();
    expect(a.gobierna).toBe('—');
    expect(a.Preq).toBeNull();
  });

  it('brazo NO se invierte si el ramal se dibujó del extremo remoto hacia la intersección', () => {
    /* La cola (remota) queda en difusa lejana junto al paralelo superior y la cabeza apoya
     * a 0 sobre el anfitrión: entre difusas manda la más cercana (la cabeza), así el brazo
     * se mide del último que fluye a la intersección (3,00 m) y no desde el extremo libre. */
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
      ],
      bajantes: [{ id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 20, y: 10 }],
    };
    const { estado } = extraerGris([{ planId: 'p1', label: 'P1', npt: 0, doc }]);
    const redP1 = estado.redes['p1'];
    const rd = calcularRed(redP1);
    const f = filasRamales(redP1, rd).find((x) => x.id === 'p1|tip')!;
    expect(f.fluyen).toBe(2);
    cerca(f.brazo, 3);
  });

  it('filasDetalleNudo: R2 con pasos q 16.34 → P 8.51 → 13.84 (ramales en orden ascendente)', () => {
    const det = filasDetalleNudo(R.red!);
    expect(det.map((d) => d.nombre)).toEqual(['R1', 'R2', 'R3']);
    const r2 = det.find((d) => d.nombre === 'R2')!;
    expect(r2.rociadores).toBe('1–5');
    expect(r2.dn).toBe('1 1/2"');
    expect(r2.C).toBe(120);
    /* Los 5 rociadores que fluyen generan 5 pasos + el de llegada al nudo A. */
    expect(r2.pasos).toHaveLength(5);
    const p0 = r2.pasos[0];
    cerca(p0.Pini!, 8.51);
    cerca(p0.q!, 16.34);
    cerca(p0.Q!, 16.34);
    cerca(p0.L!, 4.3);
    cerca(p0.Pfin!, 8.67);
    expect(p0.ni).toBe('1');
    expect(p0.nf).toBe('2');
    const pFin = r2.pasos[r2.pasos.length - 1];
    expect(pFin.nf).toBe('A');
    cerca(pFin.Pfin!, 13.84);
    cerca(pFin.Q!, 87.87);
    expect(r2.pasos.every((p) => p.ok)).toBe(true);
    /* Cada ramal con res aparece una vez y con sus rociadores. */
    expect(det[2].rociadores).toBe('11–16');
  });

  it('filasDetalleNudo: el último paso rotula el nudo de conexión con su nombre visible', () => {
    const det = filasDetalleNudo(R.red!, { A: { def: true, nombre: 'Nudo A' } });
    const r2 = det.find((d) => d.nombre === 'R2')!;
    const pFin = r2.pasos[r2.pasos.length - 1];
    /* El rociador final del tramo (ni) queda numérico; el fin ya no es la clave interna. */
    expect(pFin.nf).toBe('Nudo A');
    expect(pFin.ni).toBe('5');
    expect(r2.pasos[0].ni).toBe('1');
    expect(r2.pasos[0].nf).toBe('2');
    /* El rótulo es la etiqueta del dibujo (RRCI1), no el código interno R1 del extractor. */
    const redEtiqueta = {
      ...R.red!,
      rams: R.red!.rams.map((x, i) => (i === 0 ? { ...x, r: { ...x.r, id: 'p1|RRCI1#s2r' } } : x)),
    };
    expect(filasDetalleNudo(redEtiqueta).some((d) => d.nombre === 'RRCI1')).toBe(true);
  });

  it('filasDetalleNudo: los ramales van en orden ascendente por su número aunque el cálculo los emita al revés', () => {
    const redAlReves = {
      ...R.red!,
      rams: [...R.red!.rams].reverse(),
    };
    const det = filasDetalleNudo(redAlReves);
    expect(det.map((d) => d.nombre)).toEqual(['R1', 'R2', 'R3']);
  });
});
