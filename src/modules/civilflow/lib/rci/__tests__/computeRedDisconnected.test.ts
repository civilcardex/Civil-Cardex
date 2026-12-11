import { describe, it, expect } from 'vitest';
import { computeRed } from '../network.ts';
import { criterios } from '../criteria.ts';
import type { CalcCtx, Red } from '../types.ts';

// Regresión 2026-12-05: los ramales sin conexión resuelta se exportan igual a la tabla (ped.
// usuario), pero NO deben invalidar la red completa. Antes `computeRed` apilaba un error por
// cada uno y la tipología quedaba «Incompleta»: las tablas de Hidráulica no mostraban datos.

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
    expect(rd.errs).toEqual([
      'El nudo C no tiene salida: conéctelo con un tramo hacia D.',
      'Ningún ramal llega al nudo D.',
    ]);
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

  it('nudo con UNA entrada y VARIAS salidas: no es error (mínimo una entrada)', () => {
    /* Pedido usuario: «lo que interesa es que mínimo tenga una entrada, no importa cuántas
     * salidas». B recibe R1 y descarga por dos tramos (B→C y B→D); antes el segundo tramo
     * apilaba «más de un tramo de salida» como error. */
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
    expect(rd.errs.join('\n')).not.toContain('más de un tramo de salida');
    expect(rd.avisos.join('\n')).toContain('más de un tramo de salida');
  });
});
