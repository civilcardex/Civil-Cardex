import { describe, it, expect } from 'vitest';
import { revisarApoyos, type PisoApoyos } from './drawingSupports';

function piso(id: string, npt: number | null, anclado = true): PisoApoyos {
  return {
    planId: id,
    label: 'Piso ' + id,
    npt,
    mPorPx: 1,
    doc: {
      bajantes: [{ id, code: 'M1', tipo: 'montante', net: 'rci', x: 10, y: 0 }],
      ramales: [
        {
          id: 'R1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [10, 0],
            [20, 0],
          ],
          accesorioFin: 'colgante',
          accMed: anclado ? { accMed1: 'riostra4v' } : {},
        },
      ],
    },
  };
}
describe('Apoyos en el dibujo', () => {
  it('mide por cota, admite el límite y considera solo las losas configuradas', () => {
    const niveles = [piso('3', 8), piso('1', 0), piso('2', 4, false)];
    expect(revisarApoyos(niveles, true, false)).toMatchObject([{ medida: 8, limite: 7.6 }]);
    expect(revisarApoyos(niveles, true, true)).toEqual([]);
    expect(revisarApoyos(niveles, false, false)).toEqual([]);
    expect(revisarApoyos([piso('1', 0), piso('2', 7.6)], true, false)).toEqual([]);
  });
  it('no une montantes distintos con el mismo código de un piso', () => {
    const p = piso('1', 0);
    p.doc!.bajantes = [
      ...p.doc!.bajantes!,
      { id: 'otro', code: 'M1', tipo: 'montante', net: 'rci', x: 50, y: 0 },
    ];
    const avisos = revisarApoyos([p, piso('2', 10)], true, false);
    expect(avisos.some((a) => a.detalle.includes('ambiguo'))).toBe(true);
    expect(avisos.every((a) => a.medida === null)).toBe(true);
  });
  it('deja pendiente una cota desconocida y la cima sin riostra', () => {
    expect(revisarApoyos([piso('1', null), piso('2', 4, false)], true, true)).toMatchObject([
      { medida: null },
      { medida: null },
    ]);
  });
  it('una cuatro vías fuera de la conexión no cubre el montante ni el ramal', () => {
    const p = piso('1', 0);
    p.doc!.ramales = [
      {
        net: 'rci',
        tipo: 'ramal',
        pts: [
          [0, 0],
          [2, 0],
        ],
        accesorioInicio: 'riostra4v',
      },
    ];
    expect(revisarApoyos([p], true, false)).toMatchObject([
      { detalle: expect.stringContaining('Vincule') },
      { regla: 'Ramal sin soportes', medida: null, detalle: '' },
      { detalle: expect.stringContaining('superior') },
    ]);
  });
});
