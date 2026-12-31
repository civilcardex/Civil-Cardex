/**
 * Ramal final de derivación (el que llega al gabinete/montante de cada piso): SIEMPRE toma el
 * Ø efectivo de la sección del montante de su piso base, aunque traiga Ø digitado menor o auto
 * (ped. usuario 2026-12-30). Los demás ramales conservan su Ø calculado/digitado.
 * Ej: R3 derivFinal con Ø 1/2″ digitado y montante global de 4″ → res.dn = 4″.
 */
import { describe, expect, it } from 'vitest';
import { clasificar, compute } from '../index.ts';
import { ejemploVerificacion } from '../example.ts';

describe('ramal de derivación con Ø del montante', () => {
  it('derivFinal fuerza el Ø de la sección del montante; el resto no cambia', () => {
    const st = ejemploVerificacion();
    const red = st.redes.A;
    const r3 = red.ramales.find((r) => r.nombre === 'R3')!;
    r3.derivFinal = true;
    r3.dn = '1/2"';
    const R = compute(st, clasificar(st));
    const grupo = R.edif.groups[0];
    const rd = R.edif.typ[grupo.id].rd!;
    const calcR3 = rd.rams.find((x) => x.nombre === 'R3')!;
    const calcR1 = rd.rams.find((x) => x.nombre === 'R1')!;
    expect(calcR3.res?.dn).toBe('4"');
    expect(calcR1.res?.dn).not.toBe('4"');
  });

  it('sin derivFinal el Ø digitado del ramal se conserva', () => {
    const st = ejemploVerificacion();
    const r3 = st.redes.A.ramales.find((r) => r.nombre === 'R3')!;
    r3.dn = '1/2"';
    const R = compute(st, clasificar(st));
    const grupo = R.edif.groups[0];
    const rd = R.edif.typ[grupo.id].rd!;
    const calcR3 = rd.rams.find((x) => x.nombre === 'R3')!;
    expect(calcR3.res?.dn).toBe('1/2"');
  });
});
