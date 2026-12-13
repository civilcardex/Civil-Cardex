import { describe, expect, it } from 'vitest';
import {
  alimentacionAfEfectiva,
  alternarRedActiva,
  colorEfectivoRed,
  contarRedesPrincipales,
  filasRedesActivas,
  ordenarRedesActivas,
  redesTrasAlimentacionAf,
} from '../workarea/infoTab/activeNetworkChoices.ts';
import { REDES } from '../../constants/uiConfig';

// Caracterización de la política que vivía inline en ActiveNetsCard (tarjeta «Redes
// activas»): orden visual, subredes ocultas sin padre, espejo san↔vent, asimetría
// ll/gas (la subred queda latente en el set) y alimentación de af (Agua Fría).

const ids = (arr: readonly { id: string }[]) => arr.map((r) => r.id);

describe('ordenarRedesActivas', () => {
  it('con el catálogo real: ll, recolectora, af, ac, rci, gas, rejillas, san, vent (sin ep/bom)', () => {
    expect(ids(ordenarRedesActivas(REDES))).toEqual([
      'll',
      'recolectora',
      'af',
      'ac',
      'rci',
      'gas',
      'rejillas',
      'san',
      'vent',
    ]);
  });

  it('con catálogo parcial conserva el orden relativo y excluye ep/bom', () => {
    const parcial = [
      { id: 'san' },
      { id: 'ep' },
      { id: 'af' },
      { id: 'll' },
      { id: 'bom' },
      { id: 'gas' },
    ];
    expect(ids(ordenarRedesActivas(parcial))).toEqual(['af', 'll', 'gas', 'san']);
  });
});

describe('filasRedesActivas', () => {
  const ordenadas = ordenarRedesActivas(REDES);

  it('oculta la subred sin padre activo y marca on/esSub/padreOn en las visibles', () => {
    const filas = filasRedesActivas(ordenadas, new Set(['san', 'af']));
    expect(ids(filas.map((f) => f.red))).toEqual(['ll', 'af', 'ac', 'rci', 'gas', 'san', 'vent']);
    const vent = filas.find((f) => f.red.id === 'vent');
    expect(vent).toMatchObject({ on: false, esSub: true, padreOn: true });
    const af = filas.find((f) => f.red.id === 'af');
    expect(af).toMatchObject({ on: true, esSub: false, padreOn: true });
  });

  it('con el padre activo la subred aparece', () => {
    const filas = filasRedesActivas(ordenadas, new Set(['ll', 'recolectora', 'gas', 'rejillas']));
    expect(ids(filas.map((f) => f.red))).toContain('recolectora');
    expect(ids(filas.map((f) => f.red))).toContain('rejillas');
  });
});

describe('alternarRedActiva', () => {
  it('enciende/apaga una red simple', () => {
    expect(alternarRedActiva(new Set(['af']), 'af')).toEqual(new Set());
    expect(alternarRedActiva(new Set(), 'af')).toEqual(new Set(['af']));
  });

  it('san espeja vent: encender san suma vent; apagar san la borra', () => {
    expect(alternarRedActiva(new Set(), 'san')).toEqual(new Set(['san', 'vent']));
    expect(alternarRedActiva(new Set(['san', 'vent']), 'san')).toEqual(new Set());
  });

  it('apagar ll/gas NO borra la subred: queda latente en el set', () => {
    expect(alternarRedActiva(new Set(['ll', 'recolectora']), 'll')).toEqual(
      new Set(['recolectora']),
    );
    expect(alternarRedActiva(new Set(['gas', 'rejillas']), 'gas')).toEqual(new Set(['rejillas']));
  });

  it('ramas defensivas: subred sin padre se enciende sumando el padre (recolectora/rejillas) o sola (vent)', () => {
    expect(alternarRedActiva(new Set(), 'recolectora')).toEqual(new Set(['ll', 'recolectora']));
    expect(alternarRedActiva(new Set(), 'rejillas')).toEqual(new Set(['gas', 'rejillas']));
    expect(alternarRedActiva(new Set(), 'vent')).toEqual(new Set(['vent']));
  });

  it('no muta el set de entrada', () => {
    const entrada = new Set(['san']);
    alternarRedActiva(entrada, 'af');
    expect(entrada).toEqual(new Set(['san']));
  });
});

describe('alimentación de af (Agua Fría)', () => {
  it('redesTrasAlimentacionAf: ep suma ep; tanque/red lo borran', () => {
    expect(redesTrasAlimentacionAf(new Set(['af']), 'ep')).toEqual(new Set(['af', 'ep']));
    expect(redesTrasAlimentacionAf(new Set(['af', 'ep']), 'tanque')).toEqual(new Set(['af']));
    expect(redesTrasAlimentacionAf(new Set(['af', 'ep']), 'red')).toEqual(new Set(['af']));
  });

  it('alimentacionAfEfectiva degrada ep→red solo con af activa y ep ausente', () => {
    expect(alimentacionAfEfectiva(new Set(['af']), 'ep')).toBe('red');
    expect(alimentacionAfEfectiva(new Set(['af', 'ep']), 'ep')).toBe('ep');
    expect(alimentacionAfEfectiva(new Set(), 'ep')).toBe('ep');
    expect(alimentacionAfEfectiva(new Set(['af']), 'tanque')).toBe('tanque');
  });
});

describe('contarRedesPrincipales', () => {
  it('excluye ep, bom y las subredes del numerador y del total', () => {
    const catalogo = [{ id: 'san' }, { id: 'vent' }, { id: 'ep' }, { id: 'af' }, { id: 'll' }];
    expect(contarRedesPrincipales(catalogo, new Set(['san', 'ep', 'll']))).toEqual({
      activas: 2,
      total: 3,
    });
  });
});

describe('colorEfectivoRed', () => {
  it('recolectora hereda el color de ll y rejillas el de gas', () => {
    expect(colorEfectivoRed('recolectora', {})).toEqual({
      cssVar: '--ll',
      currentColor: '#8B5CF6',
    });
    expect(colorEfectivoRed('rejillas', { gas: '#123456' })).toEqual({
      cssVar: '--gas',
      currentColor: '#123456',
    });
  });

  it('el resto usa su propio color con fallback #666', () => {
    expect(colorEfectivoRed('san', { san: '#abcdef' })).toEqual({
      cssVar: '--san',
      currentColor: '#abcdef',
    });
    expect(colorEfectivoRed('af', {})).toEqual({ cssVar: '--af', currentColor: '#666' });
  });
});
