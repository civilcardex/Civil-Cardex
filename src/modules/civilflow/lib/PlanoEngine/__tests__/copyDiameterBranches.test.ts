import { describe, expect, it } from 'vitest';
import { propagarSanDiametroAguasAbajo } from '../drawingFlow.ts';
import { diamPulgFromLabel } from '../../../utils/diamInchesFromLabel.ts';
import type { PlanoRamal } from '../PlanoState.ts';
import {
  cadenaRS8Real,
  cicloTribTrib,
  finRemotoExcluye,
  ramalReceptorCruzadoSinMerges,
  tribReceptorCruzadoSinMerges,
} from './diameterCopyFixtures.ts';

/* ── Diámetros: cruces sin genealogía y cadenas de tributarios ── */
const pulg = (r: PlanoRamal) => diamPulgFromLabel(r.diametro || '');

describe('cruces sin genealogía', () => {
  it('generalizado: tributario receptor con fin cruzados SIN mergesFrom (trib→trib)', () => {
    // Misma topología que el caso real pero sobre tributarios: los fin se apuntan entre
    // participantes de la unión y no hay mergesFrom — el waiver debe ser geométrico.
    const { t1, t2, t3 } = tribReceptorCruzadoSinMerges();
    propagarSanDiametroAguasAbajo([t1, t2, t3] as never, 'T2RS1');
    expect(t3.diametro).toBe('4"');
    expect(t2.diametro).toBe('2"');
  });

  it('generalizado: ramal receptor con llegadores trib+ramal y fin cruzados sin mergesFrom', () => {
    const { rs1, t1, rs3 } = ramalReceptorCruzadoSinMerges();
    propagarSanDiametroAguasAbajo([rs1, t1, rs3] as never, 'RS1');
    expect(rs3.diametro).toBe('4"');
    expect(t1.diametro).toBe('2"');
  });

  it('fin hacia un elemento REMOTO sigue excluyendo (co-sumidero real)', () => {
    // T1 declara fin hacia RS9, que está en OTRO lugar: su descarga NO es para T2.
    const { t1, t2, rs9 } = finRemotoExcluye();
    propagarSanDiametroAguasAbajo([t1, t2, rs9] as never, 'T1');
    expect(t2.diametro).toBe('2"');
  });
});

describe('cadenas de tributarios', () => {
  it('maraña real (volcado RS8): tronco T6→T1→T2→T4→RS8 se llena aunque T6 no tenga diámetro', () => {
    // Cadena vertical real: T7(2") y T9(2") llegan a T1; T6 (tronco inicial SIN diámetro y SIN
    // llegadores) también llega a la unión T1/T2; T4→RS8 con RS9(4") llegando a RS8.
    // Con la compuerta estricta, T6 (que nunca se autoasigna) congelaba toda la cadena.
    const { t6, t1, t2, t4, rs8, ramales } = cadenaRS8Real();
    // El usuario asigna T7 (lateral): la cadena completa se llena EN VIVO.
    propagarSanDiametroAguasAbajo(ramales as never, 'T7');
    expect(t1.diametro).toBe('2"');
    expect(t2.diametro).toBe('2"');
    expect(t4.diametro).toBe('2"');
    // RS8 recibe también a RS9 (4"): toma el MAYOR.
    expect(rs8.diametro).toBe('4"');
    // T6 (sin llegadores) permanece como está — el usuario lo asigna a mano.
    expect(t6.diametro).toBe('');
    // Al asignar T6 = 3": T6 descarga en la unión donde NACE T2 → receptor = T2, que toma el
    // mayor de SUS llegadores (T1 2", T6 3") = 3". T4 lo sigue. RS8 se sostiene en 4" (RS9).
    t6.diametro = '3"';
    propagarSanDiametroAguasAbajo(ramales as never, 'T6');
    expect(t2.diametro).toBe('3"');
    expect(t4.diametro).toBe('3"');
    expect(rs8.diametro).toBe('4"');
    expect(t1.diametro).toBe('2"');
  });

  it('ciclo trib→trib converge (sin colgarse ni alternar)', () => {
    const { t1, t2 } = cicloTribTrib();
    propagarSanDiametroAguasAbajo([t1, t2] as never, 'T1');
    expect(pulg(t1)).toBe(4);
    expect(pulg(t2)).toBe(4);
  });
});
