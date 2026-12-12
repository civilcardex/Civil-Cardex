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
     * nudo (H-10); queda el diagnóstico local de rama muerta y el «ningún ramal llega». */
    expect(rd.errs).toEqual([
      'El nudo C no tiene salida: conéctelo con un tramo hacia D.',
      'Ningún ramal llega al nudo D.',
    ]);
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
    expect(rd.errs).toContain('El nudo D no tiene salida: conéctelo con un tramo hacia A.');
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

  it('una entrada basta en un nudo con varias salidas; la rama muerta sí se diagnostica', () => {
    /* Pedido usuario: «lo que interesa es que mínimo tenga una entrada, no importa cuántas
     * salidas». B recibe R1 y descarga por dos tramos (B→C y B→D): B no genera error.
     * Pero C queda sin continuación: aunque C está en la componente de la raíz vía B,
     * se diagnostica la rama muerta (su Q no tiene a dónde ir; sin reparto con
     * conservación el Q completo de B se duplica en cada salida — solo se restaura
     * el diagnóstico, no el reparto). */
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
    expect(rd.errs).toEqual(['El nudo C no tiene salida: conéctelo con un tramo hacia D.']);
    expect(rd.nodes.B.inflows.map((aporte) => aporte.tipo)).toEqual(['ramal']);
    expect(rd.nodes.B.Q).toBeGreaterThan(0);
    expect(rd.rt?.solved).toBe(true);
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
