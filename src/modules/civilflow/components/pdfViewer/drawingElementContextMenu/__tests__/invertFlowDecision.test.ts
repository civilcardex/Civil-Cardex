import { describe, expect, it } from 'vitest';
import {
  evaluateInvertPostFlip,
  invertNeedsUcMoveConfirmation,
  tributaryFlowBlocked,
  ucInfoFromRecords,
} from '../invertFlowDecision.ts';
import type { PlanoRamal } from '../../../../lib/PlanoEngine/PlanoState.ts';
import { junctionHasIncomingFlow } from '../../../../utils/flowDirection.ts';

function mkRamal(partial: Record<string, unknown>): PlanoRamal {
  return {
    id: 'R1',
    net: 'af',
    tipo: 'ramal',
    pts: [
      [0, 0],
      [100, 0],
    ],
    ...partial,
  } as unknown as PlanoRamal;
}

describe('ucInfoFromRecords: solo el plano cargado cuenta', () => {
  const all = {
    af_R1_10: { lava: 2, ducha: 1 },
    af_R1_20: { lava: 5 },
    af_R2_10: { lava: 0 },
  };

  it('suma el registro del plano indicado', () => {
    expect(ucInfoFromRecords(all, 'af', 'R1', '10')).toEqual({ planId: '10', total: 3 });
  });

  it('mismo id en otro piso NO cuenta para este plano', () => {
    expect(ucInfoFromRecords(all, 'af', 'R1', '99')).toEqual({ planId: null, total: 0 });
    expect(ucInfoFromRecords(all, 'af', 'R1', '')).toEqual({ planId: null, total: 0 });
  });

  it('registro en cero equivale a sin UC', () => {
    expect(ucInfoFromRecords(all, 'af', 'R2', '10')).toEqual({ planId: null, total: 0 });
  });
});

describe('invertNeedsUcMoveConfirmation', () => {
  it('exige UC y vecinos directos a la vez', () => {
    expect(invertNeedsUcMoveConfirmation(0, 0)).toBe(false);
    expect(invertNeedsUcMoveConfirmation(3, 0)).toBe(false);
    expect(invertNeedsUcMoveConfirmation(0, 2)).toBe(false);
    expect(invertNeedsUcMoveConfirmation(3, 2)).toBe(true);
  });
});

describe('tributaryFlowBlocked', () => {
  it('tributario bloqueado fuera de af/ac/gas; ramal nunca', () => {
    for (const net of ['san', 'll', 'vent', 'rci']) {
      expect(tributaryFlowBlocked({ tipo: 'tributario', net })).toBe(true);
      expect(tributaryFlowBlocked({ tipo: 'ramal', net })).toBe(false);
    }
    for (const net of ['af', 'ac', 'gas']) {
      expect(tributaryFlowBlocked({ tipo: 'tributario', net })).toBe(false);
    }
  });
});

describe('evaluateInvertPostFlip (estado ya invertido)', () => {
  it('precedencia: aparato inválido y sin salida conviven en true (manda el aparato al aplicar)', () => {
    // A termina en [100,0] con aparatoFin; B también termina ahí: sin salida en la unión
    // y aparato de A en extremo compartido.
    const a = mkRamal({
      id: 'A',
      net: 'af',
      pts: [
        [0, 0],
        [100, 0],
      ],
      aparatoFin: 'lv',
    });
    const b = mkRamal({
      id: 'B',
      net: 'af',
      pts: [
        [100, 100],
        [100, 0],
      ],
    });
    const ev = evaluateInvertPostFlip([a, b], [], 'A', null, 'af');
    expect(ev.apparatusInvalid).toBe(true);
    expect(ev.noOutlet).toBe(true);
    expect(ev.tributaryBlocked).toBe(false);
  });

  it('con bId también revisa el aparato del segundo ramal', () => {
    const a = mkRamal({
      id: 'A',
      net: 'af',
      pts: [
        [0, 0],
        [100, 0],
      ],
    });
    const b = mkRamal({
      id: 'B',
      net: 'af',
      pts: [
        [100, 100],
        [100, 0],
      ],
      aparatoFin: 'lv',
    });
    expect(evaluateInvertPostFlip([a, b], [], 'A', 'B', 'af').apparatusInvalid).toBe(true);
  });

  // Misma geometría saliente para cada red: A y B nacen en la unión [100,0]
  // (origen de flujo ahí) y salen hacia [0,0] y [100,100]; ningún ramal la alcanza como destino.
  const salientesDesde100_0 = (net: string) => [
    mkRamal({
      id: 'A',
      net,
      pts: [
        [100, 0],
        [0, 0],
      ],
    }),
    mkRamal({
      id: 'B',
      net,
      pts: [
        [100, 0],
        [100, 100],
      ],
    }),
  ];

  it.each(['af', 'ac', 'gas'] as const)('sin entrante avisa en %s y no bloquea', (net) => {
    const ramales = salientesDesde100_0(net);
    // Entrada ausente de verdad, no por falta de contactos: tocan 2 ramales la unión
    // y ninguno entra (con menos de 2 contactos la regla devolvería true).
    expect(junctionHasIncomingFlow(ramales, net, [100, 0])).toBe(false);
    const ev = evaluateInvertPostFlip(ramales, [], 'A', 'B', net);
    expect(ev.warnNoIncoming).toBe(true);
    expect(ev.noOutlet).toBe(false);
    expect(ev.apparatusInvalid).toBe(false);
  });

  it('sin entrante no avisa en san pese a faltar la entrada', () => {
    const ramales = salientesDesde100_0('san');
    expect(junctionHasIncomingFlow(ramales, 'san', [100, 0])).toBe(false);
    // Sin el filtro de redes avisaría: la entrada sí falta, es el filtro quien suprime el aviso.
    expect(evaluateInvertPostFlip(ramales, [], 'A', 'B', 'san').warnNoIncoming).toBe(false);
  });

  it('tributario san queda marcado como bloqueado', () => {
    const t = mkRamal({ id: 'T1', net: 'san', tipo: 'tributario' });
    expect(evaluateInvertPostFlip([t], [], 'T1', null, 'san').tributaryBlocked).toBe(true);
  });

  it('ramal aislado: ningún flag', () => {
    const a = mkRamal({ id: 'A' });
    expect(evaluateInvertPostFlip([a], [], 'A', null, 'af')).toEqual({
      tributaryBlocked: false,
      apparatusInvalid: false,
      noOutlet: false,
      warnNoIncoming: false,
    });
  });
});
