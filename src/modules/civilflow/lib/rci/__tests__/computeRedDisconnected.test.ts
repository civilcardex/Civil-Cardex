/**
 * Regresión 2026-12-05 (motor RCI, Red Contra Incendio): los ramales sin conexión resuelta
 * se exportan igual a la tabla (pedido del usuario), pero NO deben invalidar la red
 * completa. Antes `computeRed` apilaba un error por cada uno y la tipología quedaba
 * «Incompleta»: las tablas de Hidráulica no mostraban datos.
 */
import { describe, it, expect } from 'vitest';
import { computeRed } from '../network.ts';
import { criterios } from '../criteria.ts';
import { filasNudos } from '../../../utils/rci/RCIRowsModel2.ts';
import type { CalcCtx, Red } from '../types.ts';

// Fixture de red compartida de la suite: criterios (riesgo leve húmedo) y ctx de cálculo.
const ro = criterios(
  {
    riesgo: 'Riesgo leve',
    sistema: 'Húmedo',
    htecho: '5.3',
    qr: 'Sí',
    constr: 'No combustible / no obstruida',
    techoIncl: 'No',
    ocultoComb: 'No',
  },
  { K: '5.6', Pmin: '7', S: '3.7', L: '3.5', Dmuro: '1.85' },
);

const ctx: CalcCtx = {
  K: 5.6,
  Pmin: 7,
  sistema: 'Húmedo',
  Vmax: 6,
  Pcomp: 175,
  PreqSP: 0,
  claseSP: 'Clase III',
  branches: {},
  hD: 2.5,
};

describe('computeRed con filas exportadas sin conexión', () => {
  it('un ramal sin nudo de conexión no invalida el resto de la red', () => {
    const red: Red = {
      raiz: 'D',
      nodos: { D: { z: 0 } },
      tramos: [],
      ramales: [
        {
          nombre: 'R1',
          con: 'D',
          dib: 1,
          fluDib: 1,
          Lr: 10,
          mat: 'Acero SCH 40',
          dn: '1"',
        },
        {
          nombre: 'R2',
          con: '',
          dib: 1,
          fluDib: 1,
          Lr: 5,
          mat: 'Acero SCH 40',
          dn: '1"',
        },
        {
          /* Etiqueta del dibujo en el id (`planId|idTrazo`): el aviso la muestra a ella
           * (RRCI9), no el nombre interno R3 (ped. usuario 2026-12-09). */
          nombre: 'R3',
          con: '',
          dib: 1,
          fluDib: 1,
          Lr: 5,
          mat: 'Acero SCH 40',
          dn: '1"',
          id: 'p2|RRCI9',
        },
        {
          /* Sección de un trazo (`#s1r`): el sufijo de sección se retira → RRCI8. */
          nombre: 'R4',
          con: '',
          dib: 1,
          fluDib: 1,
          Lr: 5,
          mat: 'Acero SCH 40',
          dn: '1"',
          id: 'p2|RRCI8#s1r',
        },
      ],
    };
    const rd = computeRed(red, 'D', ro, ctx);
    expect(rd.errs).toEqual([]);
    expect(rd.avisos).toEqual([
      'R2: falta el nudo de conexión.',
      'RRCI9: falta el nudo de conexión.',
      'RRCI8: falta el nudo de conexión.',
    ]);
    expect(rd.rt?.solved).toBe(true);
    expect(rd.rams[1].Qeq).toBeUndefined(); // R2 se exporta pero no entra al árbol resuelto
    // NUDO FIN del detalle: guion (vacío de las tablas), nunca el comodín «?» (ped. usuario).
    expect(rd.rams[1].rows?.at(-1)?.nf).toBe('—');
  });

  it('los mensajes de nudo usan el nombre definido en el dibujo, no la clave interna', () => {
    /* Ped. usuario: «no hay ningún nodo E» — la clave automática E es el nudo que el
     * usuario definió como C en el plano (y la raíz B es su D): el error los nombra así. */
    const red: Red = {
      raiz: 'B',
      nodos: {
        E: { z: 0, def: true, nombre: 'C' },
        B: { z: 0, def: true, nombre: 'D' },
      },
      tramos: [],
      ramales: [
        {
          nombre: 'R1',
          con: 'E',
          dib: 1,
          fluDib: 1,
          Lr: 5,
          mat: 'Acero SCH 40',
          dn: '1"',
        },
      ],
    };
    const rd = computeRed(red, 'B', ro, ctx);
    /* Sin tramos, la raíz D no está en el grafo dibujado: no hay «se interrumpe» por
     * nudo (H-10) ni rama muerta (retirada por pedido del usuario); queda solo el
     * «ningún ramal llega», con el nombre definido visible (D, no su clave B). */
    expect(rd.errs).toEqual(['Ningún ramal llega al nudo D.']);
  });

  it('raíz sin nudo definido: el aviso dice «a la derivación», nunca una clave interna fantasma', () => {
    /* Ped. usuario 2026-12-18: «no hay ningún nudo D» — la raíz D es una clave automática sin
     * registro definido en el dibujo; el mensaje no debe inventar un nudo con ese nombre. */
    const red: Red = {
      raiz: 'D',
      nodos: {
        A: { z: 0, def: true, nombre: 'A' },
        B: { z: 0, def: true, nombre: 'B' },
      },
      tramos: [],
      ramales: [
        {
          nombre: 'R1',
          con: 'A',
          dib: 1,
          fluDib: 1,
          Lr: 5,
          mat: 'Acero SCH 40',
          dn: '1"',
        },
      ],
    };
    const rd = computeRed(red, 'D', ro, ctx);
    expect(rd.errs).toEqual(['Ningún ramal llega a la derivación.']);
  });

  it('camino a la derivación por un tramo suelto (sinConexion): SÍ se avisa la interrupción hidráulica', () => {
    /* Los tramos sinConexion quedan fuera del cálculo hidráulico, así que tampoco
     * cuentan para la componente que llega a la raíz: el mensaje «se interrumpe»
     * mide conectividad hidráulica, no la dibujada. D además no tiene salida
     * hidráulica (su único tramo hacia C es suelto), así que también salta el
     * diagnóstico local de rama muerta. */
    const red: Red = {
      raiz: 'A',
      nodos: { A: { z: 0 } },
      tramos: [
        { nombre: 'T1', de: 'B', a: 'A', L: 5, mat: 'Acero SCH 40', dn: '1"' },
        {
          nombre: 'T2',
          de: 'C',
          a: 'B',
          L: 5,
          mat: 'Acero SCH 40',
          dn: '1"',
          sinConexion: true,
        },
        {
          nombre: 'T3',
          de: 'D',
          a: 'C',
          L: 5,
          mat: 'Acero SCH 40',
          dn: '1"',
          sinConexion: true,
        },
      ],
      ramales: [
        {
          nombre: 'R1',
          con: 'D',
          dib: 1,
          fluDib: 1,
          Lr: 10,
          mat: 'Acero SCH 40',
          dn: '1"',
        },
        {
          nombre: 'R2',
          con: 'A',
          dib: 1,
          fluDib: 1,
          Lr: 10,
          mat: 'Acero SCH 40',
          dn: '1"',
        },
      ],
    };
    const rd = computeRed(red, 'A', ro, ctx);
    expect(rd.errs).toContain(
      'El recorrido hidráulico se interrumpe en el nudo D antes de llegar a la derivación A.',
    );
    expect(rd.errs.some((e) => e.includes('no tiene salida'))).toBe(false);
  });

  it('cadena por un ramal-eslabón sin rociadores (nudoEntrada→con): no hay rama muerta ni interrupción', () => {
    /* Ped. usuario: D está conectado por otros ramales, no hace falta un tramo directo a la
     * raíz. El eslabón D→C es un ramal sin rociadores propios entre dos nudos definidos. */
    const red: Red = {
      raiz: 'A',
      nodos: { A: { z: 0 }, B: { z: 0 }, C: { z: 0 }, D: { z: 0 } },
      tramos: [
        { nombre: 'T1', de: 'B', a: 'A', L: 5, mat: 'Acero SCH 40', dn: '1"' },
        { nombre: 'T2', de: 'C', a: 'B', L: 5, mat: 'Acero SCH 40', dn: '1"' },
      ],
      ramales: [
        {
          nombre: 'RL',
          con: 'C',
          nudoEntrada: 'D',
          dib: 0,
          fluDib: 0,
          Lr: 5,
          mat: 'Acero SCH 40',
          dn: '1"',
          c90: 1,
        },
        {
          nombre: 'R1',
          con: 'D',
          dib: 1,
          fluDib: 1,
          Lr: 10,
          mat: 'Acero SCH 40',
          dn: '1"',
        },
      ],
    };
    const rd = computeRed(red, 'A', ro, ctx);
    expect(rd.errs.some((e) => e.includes('no tiene salida'))).toBe(false);
    expect(rd.errs.some((e) => e.includes('se interrumpe en el nudo D'))).toBe(false);
    /* H-01: la conducción sin rociadores lleva su longitud real (Lr = 5 m) y su codo 90° a la
     *  fila hidráulica, no L = 0: con Q (Caudal) > 0 la efectiva (Lt = L + equivalentes) y la
     *  pérdida por fricción (Pf) son > 0 y el caudal recibido en D se conserva hasta C. */
    const eslabon = rd.rams.find((x) => x.nombre === 'RL')!;
    expect(eslabon.rows).toHaveLength(1);
    expect(eslabon.rows![0]).toMatchObject({
      ni: 'D',
      nf: 'C',
      mat: 'Acero SCH 40',
      dn: '1"',
      L: 5,
      c90: 1,
      zi: 0,
      zf: 0,
    });
    const paso = eslabon.res!.rows[0]!;
    expect(paso.ok).toBe(true);
    if (!paso.ok) throw new Error('paso del eslabón incompleto');
    expect(paso.Lt).toBeGreaterThan(5); // 5 m de tubo + el equivalente del codo 90°
    expect(paso.Pf).toBeGreaterThan(0);
    expect(paso.PfAcc).toBeGreaterThan(0);
    expect(paso.Q).toBeGreaterThan(0);
    expect(paso.Q).toBeCloseTo(rd.nodes.D.Q!); // conserva el caudal recibido en D
    expect(eslabon.res!.Qend).toBeCloseTo(rd.nodes.D.Q!);
    expect(eslabon.res!.Pend).toBeGreaterThan(paso.Pini); // Pe = 0: sube solo por fricción
    /* Mismo D→C como tramo común (5 m, mismo codo): idéntica efectiva y fricción que el eslabón. */
    const rdTramo = computeRed(
      {
        ...red,
        ramales: red.ramales.filter((x) => x.nombre !== 'RL'),
        tramos: [
          ...red.tramos,
          { nombre: 'T3', de: 'D', a: 'C', L: 5, mat: 'Acero SCH 40', dn: '1"', c90: 1 },
        ],
      },
      'A',
      ro,
      ctx,
    );
    expect(rdTramo.errs).toEqual([]);
    const pasoTramo = rdTramo.tramos.find((y) => y.de === 'D' && y.a === 'C')!.res!.rows[0]!;
    expect(pasoTramo.ok).toBe(true);
    if (!pasoTramo.ok) throw new Error('paso del tramo equivalente incompleto');
    expect(pasoTramo.Lt).toBeCloseTo(paso.Lt);
    expect(pasoTramo.Pf).toBeCloseTo(paso.Pf);
  });

  it('un tramo sin nudos de red se avisa y no invalida el resto (sale en la tabla de Tramos)', () => {
    const red: Red = {
      raiz: 'D',
      nodos: { D: { z: 0 } },
      tramos: [{ nombre: 'T9', de: '', a: '', L: 12, mat: 'Acero SCH 40', dn: '2"' }],
      ramales: [
        {
          nombre: 'R1',
          con: 'D',
          dib: 1,
          fluDib: 1,
          Lr: 10,
          mat: 'Acero SCH 40',
          dn: '1"',
        },
      ],
    };
    const rd = computeRed(red, 'D', ro, ctx);
    expect(rd.errs).toEqual([]);
    expect(rd.avisos).toContain('Tramo T9: sin nudos de red; se exporta sin cálculo hidráulico.');
    expect(rd.rt?.solved).toBe(true);
  });

  it('una sección entre intersecciones (sinConexion) no cablea, no calcula y no avisa', () => {
    const red: Red = {
      raiz: 'D',
      nodos: { D: { z: 0 } },
      tramos: [
        {
          nombre: 'T9',
          de: 'X',
          a: 'Y',
          L: 5,
          mat: 'Acero SCH 40',
          dn: '2"',
          sinConexion: true,
        },
      ],
      ramales: [
        {
          nombre: 'R1',
          con: 'D',
          dib: 1,
          fluDib: 1,
          Lr: 10,
          mat: 'Acero SCH 40',
          dn: '1"',
        },
      ],
    };
    const rd = computeRed(red, 'D', ro, ctx);
    expect(rd.errs).toEqual([]);
    expect(rd.avisos.join('\n')).not.toContain('sección fuera de la red principal');
    expect(rd.rt?.solved).toBe(true);
    expect(rd.nodes.X).toBeUndefined();
  });

  it('una entrada basta en un nudo con varias salidas, pero la rama terminal sin camino dirigido a la raíz se reporta (H-05)', () => {
    /* Pedido usuario: «lo que interesa es que mínimo tenga una entrada, no importa cuántas
     * salidas». B recibe R1 y descarga por dos tramos (B→C y B→D): B no genera error porque
     * B→D sí llega a la raíz. C queda terminal: pertenece a la componente vía B, pero su
     * caudal no tiene recorrido dirigido de retorno a D (H-05, antes aceptada en silencio
     * por la conectividad bidireccional). No es el antiguo aviso local de rama muerta: es
     * alcance dirigido global hacia la derivación. */
    const red: Red = {
      raiz: 'D',
      nodos: { D: { z: 0 }, C: { z: 0 } },
      tramos: [
        { nombre: 'T1', de: 'B', a: 'C', L: 5, mat: 'Acero SCH 40', dn: '1"' },
        { nombre: 'T2', de: 'B', a: 'D', L: 5, mat: 'Acero SCH 40', dn: '1"' },
      ],
      ramales: [
        {
          nombre: 'R1',
          con: 'B',
          dib: 1,
          fluDib: 1,
          Lr: 10,
          mat: 'Acero SCH 40',
          dn: '1"',
        },
      ],
    };
    const rd = computeRed(red, 'D', ro, ctx);
    expect(rd.errs.filter((mensaje) => mensaje.includes('nudo B'))).toEqual([]);
    expect(rd.errs).toEqual([
      'El nudo C no puede llegar a la derivación D siguiendo el sentido de los tramos: recibe caudal, pero no tiene recorrido hasta la derivación.',
    ]);
    expect(rd.nodes.B.inflows.map((aporte) => aporte.tipo)).toEqual(['ramal']);
    expect(rd.nodes.B.Q).toBeGreaterThan(0);
    expect(rd.rt?.solved).toBe(true); // B/D calculan; solo C queda en error dirigido
    expect(rd.nodes.D.Q).toBeGreaterThan(0);
    expect(rd.avisos).toEqual([]);

    // El mismo ramal sigue conectado, pero el rociador dibujado queda en «No fluye».
    const sinCaudal = computeRed(
      { ...red, ramales: [{ ...red.ramales[0], fluDib: 0 }] },
      'D',
      ro,
      ctx,
    );
    expect(sinCaudal.nodes.B.inflows).toEqual([]);
    expect(sinCaudal.errs.filter((mensaje) => mensaje.includes('nudo B'))).toEqual([
      'El nudo B no tiene un aporte de caudal calculado.',
    ]);
  });

  it('cadena indirecta válida D→C→B→A: cada nudo llega a la derivación pasando por otros, sin error dirigido (H-05)', () => {
    /* El alcance dirigido es transitivo: D no toca la raíz A, pero D→C→B→A sí llega. */
    const red: Red = {
      raiz: 'A',
      nodos: { A: { z: 0 }, B: { z: 0 }, C: { z: 0 }, D: { z: 0 } },
      tramos: [
        { nombre: 'T1', de: 'D', a: 'C', L: 5, mat: 'Acero SCH 40', dn: '1"' },
        { nombre: 'T2', de: 'C', a: 'B', L: 5, mat: 'Acero SCH 40', dn: '1"' },
        { nombre: 'T3', de: 'B', a: 'A', L: 5, mat: 'Acero SCH 40', dn: '1"' },
      ],
      ramales: [
        {
          nombre: 'R1',
          con: 'D',
          dib: 1,
          fluDib: 1,
          Lr: 10,
          mat: 'Acero SCH 40',
          dn: '1"',
        },
      ],
    };
    const rd = computeRed(red, 'A', ro, ctx);
    expect(rd.errs).toEqual([]);
    expect(rd.rt?.solved).toBe(true);
  });

  it('un tramo que transporta caudal de otro ramal cuenta como entrada en la tee', () => {
    const red: Red = {
      raiz: 'D',
      tramos: [
        { de: 'A', a: 'C', L: 4, dn: '1"' },
        { de: 'C', a: 'D', L: 2, dn: '1"' },
      ],
      ramales: [{ nombre: 'R1', con: 'A', dib: 1, fluDib: 1, Lr: 5, dn: '1"' }],
    };

    const rd = computeRed(red, 'D', ro, ctx);

    expect(rd.errs).toEqual([]);
    expect(rd.nodes.C.inflows.map((aporte) => aporte.tipo)).toEqual(['tramo']);
    expect(rd.nodes.C.Q).toBeGreaterThan(0);
    expect(rd.rt?.solved).toBe(true);
  });

  it('la derivación con varias salidas las lista todas en el mensaje (H-09)', () => {
    const red: Red = {
      raiz: 'D',
      nodos: { D: { z: 0 } },
      tramos: [
        { nombre: 'T1', de: 'D', a: 'X', L: 5, mat: 'Acero SCH 40', dn: '1"' },
        { nombre: 'T2', de: 'D', a: 'Y', L: 5, mat: 'Acero SCH 40', dn: '1"' },
      ],
      ramales: [
        {
          nombre: 'R1',
          con: 'D',
          dib: 1,
          fluDib: 1,
          Lr: 10,
          mat: 'Acero SCH 40',
          dn: '1"',
        },
      ],
    };
    const rd = computeRed(red, 'D', ro, ctx);
    expect(rd.errs).toContain(
      'La derivación D tiene tramos de salida (D → X, D → Y): la red del piso termina en D. Elimine esos tramos o elija otra derivación.',
    );
  });

  it('la tabla de nudos lista todos los destinos de un nudo con varias salidas (H-09)', () => {
    const red: Red = {
      raiz: 'D',
      tramos: [
        { nombre: 'T1', de: 'B', a: 'C', L: 5, mat: 'Acero SCH 40', dn: '1"' },
        { nombre: 'T2', de: 'B', a: 'D', L: 5, mat: 'Acero SCH 40', dn: '1"' },
      ],
      ramales: [
        {
          nombre: 'R1',
          con: 'B',
          dib: 1,
          fluDib: 1,
          Lr: 10,
          mat: 'Acero SCH 40',
          dn: '1"',
        },
      ],
    };
    const rd = computeRed(red, 'D', ro, ctx);
    const b = filasNudos(rd).find((f) => f.nudo === 'B')!;
    expect(b.seAlimentaDe).toBe('C, D');
  });
});
