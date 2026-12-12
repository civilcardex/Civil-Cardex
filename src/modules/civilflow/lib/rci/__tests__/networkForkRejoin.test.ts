/**
 * R-02 (revisión 2026-12-11, motor RCI — Red Contra Incendio): un nudo con dos salidas que
 * vuelven a reunirse no puede calcularse (el caudal completo iría por cada camino y se
 * sumaría). Se rechaza explícito; una bifurcación que no se reúne sí es válida.
 */
import { describe, it, expect } from 'vitest';
import { computeRed } from '../network.ts';
import { criterios } from '../criteria.ts';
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

/** Tramo mínimo de 10 m en 2" entre dos nudos (solo cambia nombre/de/a/material). */
const fila = (nombre: string, de: string, a: string, mat = 'Acero SCH 40') => ({
  nombre,
  de,
  a,
  mat,
  dn: '2"',
  L: 10,
});

describe('computeRed · bifurcación que se reúne', () => {
  it('dos caminos desde B que se reúnen en A invalidan el cálculo con error explícito', () => {
    const red: Red = {
      raiz: 'A',
      nodos: { A: { z: 0 }, B: { z: 0 }, C1: { z: 0 }, C2: { z: 0 } },
      ramales: [],
      tramos: [
        fila('T1', 'B', 'C1'),
        fila('T2', 'B', 'C2'),
        fila('T3', 'C1', 'A'),
        fila('T4', 'C2', 'A'),
      ],
    };
    const rd = computeRed(red, 'A', ro, ctx);
    expect(rd.errs.join('\n')).toContain('vuelven a reunirse');
    expect(rd.errs.join('\n')).toContain('bifurca');
  });

  it('una bifurcación que NO se reúne no agrega ese error', () => {
    const red: Red = {
      raiz: 'A',
      nodos: { A: { z: 0 }, B: { z: 0 }, C1: { z: 0 }, C2: { z: 0 } },
      ramales: [],
      tramos: [fila('T1', 'B', 'C1'), fila('T2', 'B', 'C2')],
    };
    const rd = computeRed(red, 'A', ro, ctx);
    expect(rd.errs.join('\n')).not.toContain('vuelven a reunirse');
  });
});
