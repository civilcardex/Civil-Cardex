import { describe, it, expect, beforeEach } from 'vitest';
import { validateBeforeClose } from './closeValidation';
import type { PlanoRamal } from '../../lib/PlanoEngine/PlanoState.ts';
import {
  R,
  RS1,
  makeAlertas,
  makeEngine,
  resetStorage,
  setLS,
} from './closeValidationTestHelpers.ts';

const { alertas, onAlert } = makeAlertas();

// Validación GLOBAL (orig. usuario): los pisos NO cargados también bloquean el cierre —
// diámetros pendientes y bajante con diámetro menor al de su ramal, en cualquier piso.
describe('validateBeforeClose — validación global multi-piso', () => {
  beforeEach(() => {
    resetStorage();
    alertas.length = 0;
  });

  const planos2 = [
    { id: 1, nivel: 1, name: 'P1', status: 'confirmed' },
    { id: 2, nivel: 2, name: 'P2', status: 'confirmed' },
  ] as unknown as Parameters<typeof validateBeforeClose>[1];

  it('ramal sin diámetro en OTRO piso bloquea el cierre (con prefijo de piso)', () => {
    setLS('civilflow_trazos_2', {
      ramales: [{ id: 'RS9', net: 'san', tipo: 'ramal', label: 'RS9', diametro: '', uc: 5 }],
      bajantes: [],
    });
    const ok = validateBeforeClose(makeEngine([RS1()]), planos2, onAlert);
    expect(ok).toBe(false);
    expect(
      alertas.some((a) => a.title === 'Diámetros pendientes' && a.msg.includes('Piso 2')),
    ).toBe(true);
  });

  it('bajante con diámetro menor que su ramal en OTRO piso bloquea el cierre', () => {
    setLS('civilflow_trazos_2', {
      ramales: [{ id: 'RS9', net: 'san', tipo: 'ramal', label: 'RS9', diametro: '4"', uc: 5 }],
      bajantes: [
        {
          id: 'BAN9',
          net: 'san',
          tipo: 'bajante',
          code: 'BAN9',
          dNominal: '2"',
          recibeDeIds: ['RS9'],
        },
      ],
    });
    const ok = validateBeforeClose(makeEngine([RS1()]), planos2, onAlert);
    expect(ok).toBe(false);
    expect(alertas.some((a) => a.title === 'Diámetro no permitido')).toBe(true);
  });

  it('montante RCI sin Ø en el dibujo NO es diámetro pendiente (su Ø vive en Entradas)', () => {
    setLS('civilflow_trazos_2', {
      ramales: [{ id: 'RS9', net: 'san', tipo: 'ramal', label: 'RS9', diametro: '4"', uc: 5 }],
      bajantes: [{ id: 'MRCI9', net: 'rci', tipo: 'montante', code: 'MRCI9' }],
    });
    const ok = validateBeforeClose(makeEngine([RS1()]), planos2, onAlert);
    expect(ok).toBe(true);
    expect(alertas).toHaveLength(0);
  });

  it('otro piso completo → cierre permitido', () => {
    setLS('civilflow_trazos_2', {
      ramales: [{ id: 'RS9', net: 'san', tipo: 'ramal', label: 'RS9', diametro: '4"', uc: 5 }],
      bajantes: [
        {
          id: 'BAN9',
          net: 'san',
          tipo: 'bajante',
          code: 'BAN9',
          dNominal: '4"',
          recibeDeIds: ['RS9'],
        },
      ],
    });
    expect(validateBeforeClose(makeEngine([RS1()]), planos2, onAlert)).toBe(true);
    expect(alertas).toHaveLength(0);
  });
});

describe('validateBeforeClose — material rci (mismo piso, un mismo material)', () => {
  beforeEach(() => {
    resetStorage();
    alertas.length = 0;
  });

  const RC = (o: Partial<PlanoRamal>): PlanoRamal =>
    R({ id: 'RRCI1', net: 'rci', label: 'RRCI1', diametro: '2"', material: 'Acero SCH 40', ...o });

  it('todos los ramales rci con el mismo material: cierra sin alerta', () => {
    const eng = makeEngine([
      RC({ id: 'RRCI1', label: 'RRCI1', material: 'Acero SCH 40' }),
      RC({ id: 'RRCI2', label: 'RRCI2', material: 'Acero SCH 40' }),
    ]);
    expect(validateBeforeClose(eng, [], onAlert)).toBe(true);
    expect(alertas).toHaveLength(0);
  });

  it('un ramal SIN material: bloquea el cierre con la lista', () => {
    const eng = makeEngine([
      RC({ id: 'RRCI1', label: 'RRCI1', material: 'Acero SCH 40' }),
      RC({ id: 'RRCI2', label: 'RRCI2', material: '' }),
    ]);
    expect(validateBeforeClose(eng, [], onAlert)).toBe(false);
    expect(alertas[0].title).toBe('Material de ramales pendiente');
    expect(alertas[0].msg).toContain('sin material asignado');
    expect(alertas[0].msg).toContain('RRCI2');
  });

  it('materiales MEZCLADOS en el piso: bloquea nombrándolos', () => {
    const eng = makeEngine([
      RC({ id: 'RRCI1', label: 'RRCI1', material: 'Acero SCH 40' }),
      RC({ id: 'RRCI2', label: 'RRCI2', material: 'PVC C900 RDE 14' }),
    ]);
    expect(validateBeforeClose(eng, [], onAlert)).toBe(false);
    expect(alertas[0].msg).toContain('Materiales mezclados');
    expect(alertas[0].msg).toContain('Acero SCH 40');
    expect(alertas[0].msg).toContain('PVC C900 RDE 14');
  });

  it('materiales mezclados en OTRO piso confirmado: bloquea nombrando el piso', () => {
    const eng = makeEngine([RC({ id: 'RRCI1', label: 'RRCI1' })]);
    setLS('civilflow_trazos_2', {
      ramales: [
        {
          id: 'RRCI1',
          net: 'rci',
          tipo: 'ramal',
          label: 'RRCI1',
          material: 'Acero SCH 40',
          diametro: '2"',
        },
        {
          id: 'RRCI2',
          net: 'rci',
          tipo: 'ramal',
          label: 'RRCI2',
          material: 'PVC C900 RDE 14',
          diametro: '2"',
        },
      ],
    });
    const planos = [{ id: 2, status: 'confirmed' }];
    expect(validateBeforeClose(eng, planos as never, onAlert)).toBe(false);
    expect(alertas[0].msg).toContain('Materiales mezclados');
  });

  it('red san (otras redes) sin material: NO dispara el chequeo de material rci', () => {
    const eng = makeEngine([RS1()]);
    expect(validateBeforeClose(eng, [], onAlert)).toBe(true);
  });
});
