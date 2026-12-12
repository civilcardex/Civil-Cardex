import { associationEngine, seedStorage } from './associationFixtures.ts';
import { installBrowserEvents } from '../../../../test/browserFixture.ts';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { APARATOS_BY_TRAMO_KEY, TRAZOS_PREFIX } from '../../constants/storage-keys.ts';
import { applyBajanteAssociation } from '../bajanteAssociation';

// Asociación iniciada desde el piso INFERIOR cargado (fuente no cargada): la herencia
// llega igual desde el storage del piso superior.

beforeAll(installBrowserEvents);

const PLANS = [
  { id: '1', name: 'P1', nivel: 0, npt: 0, status: 'confirmed' },
  { id: '2', name: 'P2', nivel: 1, npt: 320, status: 'confirmed' },
] as never[];

const makeEngine = (planId: string) => associationEngine(planId, 'san');

function apos(): Record<string, Record<string, number>> {
  return JSON.parse(localStorage.getItem('civilflow_' + APARATOS_BY_TRAMO_KEY) || '{}');
}

beforeEach(() => {
  localStorage.clear();
  seedStorage();
});

describe('asociación desde el piso INFERIOR cargado: herencia de UDs', () => {
  it('flujo B — asociar desde el piso INFERIOR cargado (source no cargado)', () => {
    const eng = makeEngine('1');
    eng.bajantes.push({
      id: 'BAN2',
      net: 'san',
      tipo: 'bajante',
      x: 30,
      y: 30,
      recibeDeIds: ['RS1'],
      dNominal: '4"',
      origenId: null,
    } as never);

    applyBajanteAssociation(
      eng,
      {
        planId: '2',
        id: 'BAN1',
        x: 0,
        y: 0,
        net: 'san',
        dNominal: '4"',
        code: 'BAN1',
        nivelN: 1,
        npt: 320,
      },
      {
        planId: '1',
        id: 'BAN2',
        x: 30,
        y: 30,
        net: 'san',
        dNominal: '4"',
        code: 'BAN2',
        nivelN: 0,
        npt: 0,
      },
      PLANS,
    );

    const a = apos();
    expect(a['san_LD_BAN1_1']).toEqual({ san: 1 });
    const t1 = JSON.parse(localStorage.getItem('civilflow_' + TRAZOS_PREFIX + '1') || '{}');
    const b2 = (t1.bajantes || []).find((x: { id: string }) => x.id === 'BAN2');
    expect(b2?.ucAcum).toBe(1);
    expect(a['san_RS4_2']).toEqual({ san: 1 });
  });
});
