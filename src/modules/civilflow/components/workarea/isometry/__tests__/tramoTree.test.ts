/** Caracterización del árbol lateral de la isometría: orden de niveles (cubierta, pisos,
 *  sótanos), filtro de fantasmas entre pisos y omisión de redes inactivas o vacías. */
import { describe, expect, it } from 'vitest';
import { buildTramoTree, type TramoTreeNetCatalog } from '../tramoTree.ts';
import type { IsoBajante, IsoRamal } from '../geometry.ts';

const ramal = (id: string, net: string, nivel: number): IsoRamal =>
  ({ id, net, tipo: 'ramal', planNivel: nivel, planId: `plan-${nivel}` }) as IsoRamal;

const bajante = (id: string, net: string, nivel: number, ghost = false): IsoBajante =>
  ({
    id,
    net,
    tipo: 'bajante',
    planNivel: nivel,
    planId: `plan-${nivel}`,
    _isCrossFloorGhost: ghost,
  }) as IsoBajante;

const CATALOGO: TramoTreeNetCatalog[] = [
  { id: 'af', name: 'Agua Fría', col: '#4D8FF7' },
  { id: 'san', name: 'Sanitaria', col: '#F04545' },
  { id: 'gas', name: 'Gas', col: '#F5A623' },
];

describe('árbol lateral de la isometría', () => {
  it('conserva el orden del catálogo y agrupa por nivel: C, P2, P1, S1, S2', () => {
    const tree = buildTramoTree(
      CATALOGO,
      {
        af: { ramales: [ramal('a1', 'af', 0)], bajantes: [] },
        san: {
          ramales: [ramal('r-p2', 'san', 2), ramal('r-p1', 'san', 1), ramal('r-s1', 'san', -1)],
          bajantes: [bajante('b-c', 'san', 99), bajante('b-s2', 'san', -2)],
        },
        gas: { ramales: [], bajantes: [] },
      },
      new Set(['san', 'gas', 'af']),
    );
    expect(tree.map((n) => n.netId)).toEqual(['af', 'san']); // gas sin datos no aparece
    expect(tree[1].netName).toBe('Sanitaria');
    expect(tree[1].niveles.map((n) => n.label)).toEqual(['C', 'P2', 'P1', 'S1', 'S2']);
    expect(tree[1].niveles.map((n) => n.nivel)).toEqual([99, 2, 1, -1, -2]);
    expect(tree[1].niveles[1].ramales.map((r) => r.id)).toEqual(['r-p2']);
    expect(tree[1].niveles[0].bajantes.map((b) => b.id)).toEqual(['b-c']);
  });

  it('descarta fantasmas entre pisos; una red con solo fantasmas queda sin niveles', () => {
    const tree = buildTramoTree(
      CATALOGO,
      {
        san: {
          ramales: [],
          bajantes: [bajante('real', 'san', 1), bajante('real', 'san', 1, true)],
        },
        af: { ramales: [], bajantes: [bajante('fantasma', 'af', 0, true)] },
      },
      new Set(['af', 'san']),
    );
    /* La red se conserva porque tiene filas (aunque sean fantasmas) — comportamiento actual;
     * lo que se descarta es el fantasma como elemento y su nivel. */
    expect(tree.map((n) => n.netId)).toEqual(['af', 'san']);
    expect(tree[0].niveles).toEqual([]);
    expect(tree[1].niveles).toHaveLength(1);
    expect(tree[1].niveles[0].bajantes.map((b) => b.id)).toEqual(['real']);
  });

  it('omite redes inactivas aunque tengan datos', () => {
    const tree = buildTramoTree(
      CATALOGO,
      { af: { ramales: [ramal('a1', 'af', 0)], bajantes: [] } },
      new Set(['san']),
    );
    expect(tree).toEqual([]);
  });

  it('usa gris de respaldo cuando el catálogo no trae color', () => {
    const tree = buildTramoTree(
      [{ id: 'af', name: 'Agua Fría', col: '' }],
      { af: { ramales: [ramal('a1', 'af', 0)], bajantes: [] } },
      new Set(['af']),
    );
    expect(tree[0].netColor).toBe('#888');
  });

  it('conserva el orden original de los elementos dentro del nivel', () => {
    const tree = buildTramoTree(
      CATALOGO,
      {
        af: {
          ramales: [ramal('r2', 'af', 1), ramal('r1', 'af', 1), ramal('r3', 'af', 1)],
          bajantes: [],
        },
      },
      new Set(['af']),
    );
    expect(tree[0].niveles[0].ramales.map((r) => r.id)).toEqual(['r2', 'r1', 'r3']);
  });
});
