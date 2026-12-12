/**
 * R-03 (revisión 2026-12-11, motor RCI — Red Contra Incendio): la longitud equivalente
 * adicional guardada (`leqOtros`, en m) de un ramal debe llegar a la fila del último
 * tramo y sumar pérdida. Antes el armado de la fila la descartaba y el cálculo la
 * omitía en silencio. Ej: leqOtros='10' sobre 20 m aumenta la pérdida (Pf) de la fila.
 */
import { describe, it, expect } from 'vitest';
import { computeRed } from '../network.ts';
import { pipeRow } from '../hydraulics.ts';
import { criterios } from '../criteria.ts';
import type { CalcCtx, Red, TuberiaRow } from '../types.ts';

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

/** Red mínima de un ramal R1 de 20 m colgando de D, con la leqOtros (m) bajo prueba. */
function redConLeq(leqOtros: string): Red {
  return {
    raiz: 'D',
    nodos: { D: { z: 0 } },
    tramos: [],
    ramales: [
      {
        nombre: 'R1',
        con: 'D',
        dib: 2,
        fluDib: 2,
        Lr: 20,
        mat: 'Acero SCH 40',
        dn: '1"',
        leqOtros,
      },
    ],
  };
}

describe('computeRed · longitud equivalente adicional (leqOtros)', () => {
  it('10 m de leqOtros aumentan la pérdida con caudal positivo (pipeRow)', () => {
    const fila = (leqOtros: string): TuberiaRow => ({
      ni: 'A',
      nf: 'D',
      roc: true,
      mat: 'Acero SCH 40',
      dn: '2"',
      L: 20,
      leqOtros,
    });
    const sin = pipeRow(fila(''), 20, 250, ctx);
    const con = pipeRow(fila('10'), 20, 250, ctx);
    expect(sin.ok && con.ok).toBe(true);
    if (!sin.ok || !con.ok) return;
    expect(con.Pf).toBeGreaterThan(sin.Pf);
    expect(con.Lt).toBeGreaterThan(sin.Lt);
  });

  it('la fila del último tramo conserva el valor guardado', () => {
    const rd = computeRed(redConLeq('10'), 'D', ro, ctx);
    expect(rd.rams[0]!.rows?.at(-1)?.leqOtros).toBe('10');
  });
});
