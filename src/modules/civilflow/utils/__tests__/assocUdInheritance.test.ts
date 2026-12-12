import { associationEngine, seedStorage } from './associationFixtures.ts';
import { installBrowserEvents } from '../../../../test/browserFixture.ts';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { APARATOS_BY_TRAMO_KEY } from '../../constants/storage-keys.ts';
import { applyBajanteAssociation, clearBajanteAssociation } from '../bajanteAssociation';

// Repro bug 2: al asociar bajantes entre pisos, las UDs del piso superior deben llegar
// automáticamente al piso inferior: fantasma, Ldesvio y bajante original. Además, bug 1:
// el inodoro del ramal del piso superior debe sobrevivir a ciclos asociar/desasociar.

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

describe('asociación entre pisos: herencia de UDs', () => {
  it('ciclo asociar → desasociar → reasociar: el inodoro del superior sobrevive y la herencia queda estable', () => {
    const eng = makeEngine('2');
    eng.bajantes.push({
      id: 'BAN1',
      net: 'san',
      tipo: 'bajante',
      x: 0,
      y: 0,
      recibeDeIds: ['RS4'],
      dNominal: '4"',
      descargaEnId: '1|BAN2',
    } as never);

    const src = {
      planId: '2',
      id: 'BAN1',
      x: 0,
      y: 0,
      net: 'san',
      dNominal: '4"',
      code: 'BAN1',
      nivelN: 1,
      npt: 320,
    };
    const tgt = {
      planId: '1',
      id: 'BAN2',
      x: 40,
      y: 40,
      net: 'san',
      dNominal: '4"',
      code: 'BAN2',
      nivelN: 0,
      npt: 0,
    };

    applyBajanteAssociation(eng, src, tgt, PLANS);
    expect(apos()['san_RS4_2']).toEqual({ san: 1 });

    clearBajanteAssociation(eng, '2', 'BAN1', 'san', '1|BAN2', PLANS);
    expect(apos()['san_RS4_2']).toEqual({ san: 1 });

    applyBajanteAssociation(eng, src, tgt, PLANS);
    const a = apos();
    expect(a['san_RS4_2']).toEqual({ san: 1 });
    // La re-herencia no duplica: el LD vale exactamente el agregado del superior
    expect(a['san_LD_BAN1_1']).toEqual({ san: 1 });
  });
});
