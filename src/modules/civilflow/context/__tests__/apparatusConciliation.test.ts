/** Conciliación de aparatos: una edición hecha mientras cargaba el proyecto NO se pierde
 *  cuando llega la respuesta del servidor (antes se descartaba y la revisión quedaba
 *  indefinida: no volvía a guardarse). */
import { describe, expect, it } from 'vitest';
import { conciliarAps, type ApsItem } from '../ApparatusContext.tsx';

const ap = (id: string, ud: number): ApsItem => ({
  id,
  s: id,
  n: id,
  g: '',
  ucaf: 0,
  ucac: 0,
  ud,
  pmin: 0,
  pmax: 0,
  qg: 0,
  ctrl: '',
  _blkUd: false,
});

describe('conciliarAps', () => {
  it('reaplica las ediciones pendientes sobre la copia del servidor sin perder filas nuevas', () => {
    const servidor = [ap('A', 2), ap('B', 3)];
    const pendientes = [
      (p: ApsItem[]) => p.map((x) => (x.id === 'A' ? { ...x, ud: 9 } : x)),
      (p: ApsItem[]) => [...p, ap('C', 1)],
    ];
    expect(conciliarAps(servidor, pendientes).map((x) => [x.id, x.ud])).toEqual([
      ['A', 9],
      ['B', 3],
      ['C', 1],
    ]);
  });

  it('un borrado local pendiente también se reaplica', () => {
    const servidor = [ap('A', 2), ap('B', 3)];
    expect(conciliarAps(servidor, [(p) => p.filter((x) => x.id !== 'B')]).map((x) => x.id)).toEqual(
      ['A'],
    );
  });

  it('sin pendientes devuelve el servidor tal cual', () => {
    const servidor = [ap('A', 1)];
    expect(conciliarAps(servidor, [])).toBe(servidor);
  });
});
