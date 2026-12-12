import { describe, expect, it } from 'vitest';
import { resuelveDestinoBajante } from './bajanteTarget.ts';
import type { IsoBajante, IsoRamal } from '../geometry.ts';

/** Destino isométrico entre pisos, puro. Prep mínima: baj()/ram() fakes con
 *  planNivel/planId, NPT = npt (nivel de piso topografico) por piso {1:100, 2:200, 3:300}
 *  y claves compuestas 'planId|elementoId'. Ej: B1 (piso 2) sin asociación → targetZ 200. */

const baj = (over: Partial<IsoBajante> = {}): IsoBajante =>
  ({
    id: 'B1',
    net: 'san',
    tipo: 'bajante',
    planNivel: 2,
    planId: 'p2',
    x: 0,
    y: 0,
    ...over,
  }) as unknown as IsoBajante;

const ram = (over: Partial<IsoRamal> = {}): IsoRamal =>
  ({
    id: 'R1',
    net: 'san',
    tipo: 'ramal',
    planNivel: 1,
    planId: 'p1',
    x: 0,
    y: 0,
    ...over,
  }) as unknown as IsoRamal;

const NPT: Record<number, number> = { 1: 100, 2: 200, 3: 300 };

describe('resuelveDestinoBajante', () => {
  it('sin asociación: el destino es el propio piso', () => {
    const r = resuelveDestinoBajante(baj(), { ramales: [], bajantes: [] }, NPT);
    expect(r.targetZ).toBe(200);
    expect(r.targetBajante).toBeNull();
  });

  it('bomba asociada: baja hasta el piso de la bomba', () => {
    const bomba = baj({ id: 'BOM1', planNivel: 1, planId: 'p1' });
    const r = resuelveDestinoBajante(
      baj({ bombaEnId: 'p1|BOM1' }),
      { ramales: [], bajantes: [bomba] },
      NPT,
    );
    expect(r.targetBajante?.id).toBe('BOM1');
    expect(r.targetZ).toBe(100);
  });

  it('fantasma cross-floor: resuelve al bajante real del destino', () => {
    const destino = baj({ id: 'B2', planNivel: 1, planId: 'p1' });
    const ghost = baj({
      id: 'G1',
      _isCrossFloorGhost: true,
      planNivel: 1,
      planId: 'p1',
      descargaEnId: 'p2|B1',
      targetBajanteId: 'B2',
    } as never);
    const r = resuelveDestinoBajante(
      baj({ descargaEnId: 'p1|B2' }),
      { ramales: [], bajantes: [destino, ghost] },
      NPT,
    );
    expect(r.targetBajante?.id).toBe('B2');
    expect(r.targetZ).toBe(100);
  });

  it('respaldo crudo: descargaEnId a un ramal del piso inferior', () => {
    const r = resuelveDestinoBajante(
      baj({ descargaEnId: 'p1|R1' }),
      { ramales: [ram()], bajantes: [] },
      NPT,
    );
    expect(r.targetRamal?.id).toBe('R1');
    expect(r.targetZ).toBe(100);
  });

  it('un fantasma nunca resuelve su propio inverso', () => {
    const r = resuelveDestinoBajante(
      baj({ _isCrossFloorGhost: true, descargaEnId: 'p1|R1' }),
      { ramales: [ram()], bajantes: [] },
      NPT,
    );
    expect(r.targetRamal).toBeFalsy();
    expect(r.targetZ).toBe(200);
  });
});
