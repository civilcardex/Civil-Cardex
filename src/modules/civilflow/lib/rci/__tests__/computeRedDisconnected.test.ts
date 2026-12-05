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
      ],
    };
    const rd = computeRed(red, 'D', ro, ctx);
    expect(rd.errs).toEqual([]);
    expect(rd.avisos).toEqual(['R2: falta el nudo de conexión.']);
    expect(rd.rt?.solved).toBe(true);
    expect(rd.rams[1].Qeq).toBeUndefined(); // R2 se exporta pero no entra al árbol resuelto
  });
});
