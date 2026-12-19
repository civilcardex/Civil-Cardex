/**
 * Nudos definidos y mezcla con estado viejo del modelo de filas RCI (Red Contra Incendio):
 * etiquetas del registro de nudos y la tee extremo a extremo contra el «ejemplo de
 * verificación» del motor. El equilibrio vive en rowsModelBalance.test.ts y los ramales
 * sueltos en rowsModelLooseBranches.test.ts (geometrías comunes en rowsModelNodeFixtures.ts).
 */
import { describe, expect, it } from 'vitest';
import { computeRed } from '../../../lib/rci/index.ts';
import { extraerGris, mezclarOverrides } from '../extract.ts';
import type { DrawingData } from '../../drawingSyncTypes.ts';
import { filasNudos } from '../RCIRowsModel2.ts';
import { montanteRci, ramalRci } from './extractTestHelpers.ts';
import {
  R,
  calcularRed,
  docTroncoColinealCon,
  docTroncoVertical20,
} from './rowsModelNodeFixtures.ts';

describe('rowsModelNodes · nudos definidos y mezcla con estado viejo', () => {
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

  it('H-01: la mezcla conserva los especiales extraídos cuando el prev los trae vacíos', () => {
    const doc: DrawingData = {
      scaleM: 37.8,
      ramales: [
        ramalRci(
          't1',
          [
            [0, 0],
            [3.87, 0],
          ],
          3.87,
          0,
        ),
        ramalRci(
          't2',
          [
            [3.87, 0],
            [5.79, 0],
          ],
          1.92,
          0,
        ),
        ramalRci(
          'r1',
          [
            [0, 0],
            [-5, 0],
          ],
          5,
          2,
        ),
      ],
      bajantes: [montanteRci()],
    };
    const gris = extraerGris([{ planId: 'p1', label: 'P1', npt: 0, doc }]);
    const prev = mezclarOverrides(gris, null).estado;
    const filaGris = gris.estado.redes['p1']?.ramales[0];
    if (!filaGris) throw new Error('la extracción no produjo ramales');
    filaGris.esp = 'VM+DF';
    const filaPrev = prev.redes['p1']?.ramales.find((r) => r.id === filaGris.id);
    if (!filaPrev) throw new Error('el prev no trae la fila del gris');

    filaPrev.esp = '';
    const mezclado = mezclarOverrides(gris, prev).estado;
    expect(mezclado.redes['p1']?.ramales.find((r) => r.id === filaGris.id)?.esp).toBe('VM+DF');

    /* Lo digitado a mano (no vacío) sigue ganando sobre lo extraído del dibujo. */
    filaPrev.esp = 'CW';
    expect(
      mezclarOverrides(gris, prev).estado.redes['p1'].ramales.find((r) => r.id === filaGris.id)
        ?.esp,
    ).toBe('VM+DF');
    filaPrev.accManual = true;
    const mezcladoManual = mezclarOverrides(gris, prev).estado;
    expect(mezcladoManual.redes['p1']?.ramales.find((r) => r.id === filaGris.id)?.esp).toBe('CW');
  });

  it.each([false, true])(
    'una tee conserva la salida del anfitrión con rociador aguas abajo=%s',
    (rocAbajo) => {
      /* Tronco vertical con montante arriba; RRCI8 horizontal CON rociador llega al tronco
       * (clave automática A, derivación B — colisión con el nombre del usuario a propósito);
       * RRCI7 vertical con rociador apoya su punta fin='B' sobre el CUERPO de RRCI8 a mitad.
       * El anfitrión debe partirse en B: su tramo aguas arriba descarga en B, el de abajo es
       * T real B→A, RRCI7 conecta en B y la derivación cierra sin «ningún ramal llega». */
      const doc = docTroncoVertical20([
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
      ]);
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
    const doc = docTroncoVertical20([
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
    ]);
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

  it('nudo con ramal conectado SIN flujo: aparece como aporte (sin valores) y no gobierna', () => {
    /* Orig. usuario: «todos conectados pero la tabla vacía» — el ramal llega al nudo con
     * todos sus rociadores NF (fluyen 0): debe listarse como aporte con —, sin gobernar. */
    const doc = docTroncoColinealCon({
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
    });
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
});
