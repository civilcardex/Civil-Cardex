/**
 * Test del resumen de accesorios del brazo (brazoAccessories): los números deben cuadrar con
 * la misma matemática del cálculo (LEQ × cfOf(C) × (id/ref40)^4.87 + leqOtros + especiales).
 * Ej: 1 codo 90° + 1 tee en 4" acero húmedo → (3,05 + 6,10) × 1 = 9,15 m.
 */
import { describe, expect, it } from 'vitest';
import type { EspAcc } from '../../../lib/rci/types.ts';
import { brazoAccessories, textoResumenBrazo } from '../rowsModel/brazoAccessories.ts';

/** Fila mínima: Ø 4" en acero SCH 40 (id = ref40 → sin factor de diámetro) sin accesorios. */
const filaBase = {
  dn: '4"',
  dnUsado: null,
  mat: 'Acero SCH 40',
  esp: '',
  leqOtros: null,
};

/** Catálogo mínimo para los especiales (solo lo que cada test necesita). */
const catDF: EspAcc[] = [{ cod: 'DF', nombre: '', modo: 'LD', valor: 10, qref: '' }];

describe('brazoAccessories', () => {
  it('1 codo 90° + 1 tee en 4" acero húmedo → Leq (3,05+6,10)×1 = 9,15 m y resumen del botón', () => {
    const res = brazoAccessories({ ...filaBase, c90: 1, tee: 1 }, 'Húmedo');
    expect(res.total).toBeCloseTo(3.05 + 6.1, 6);
    expect(textoResumenBrazo(res)).toBe('1 codo 90° · 1 tee giro — Leq 9,15 m');
    expect(res.unk).toEqual([]);
    expect(res.vacio).toBe(false);
    /* Las 7 partes NFPA siempre presentes; ret marcada fija (no seleccionable en UI). */
    expect(res.partes.filter((p) => !p.especial)).toHaveLength(7);
    const ret = res.partes.find((p) => p.cod === 'ret')!;
    expect(ret.fija).toBe(true);
    expect(ret.n).toBe(0);
  });

  it('sistema seco (C=100) corrige por cfOf: 9,15 × 0,713 = 6,52 m', () => {
    const res = brazoAccessories({ ...filaBase, c90: 1, tee: 1 }, 'Seco');
    expect(res.total).not.toBeNull();
    expect(res.total!).toBeCloseTo((3.05 + 6.1) * 0.713, 6);
  });

  it('esp «DF» con catálogo LD 10 → parte «1 detector de flujo» con L/D × diámetro interior', () => {
    /* 4" SCH 40: diámetro interior 102,26 mm → LD 10 → 10 × 102,26/1000 = 1,0226 m. */
    const res = brazoAccessories({ ...filaBase, esp: 'DF' }, 'Húmedo', catDF);
    const df = res.partes.find((p) => p.especial)!;
    expect(df.nombre).toBe('detector de flujo');
    expect(df.n).toBe(1);
    expect(df.leqUnit).toBeCloseTo(1.0226, 6);
    expect(res.total).toBeCloseTo(1.0226, 6);
    expect(textoResumenBrazo(res)).toBe('1 detector de flujo — Leq 1,02 m');
  });

  it('ret guardada aparece en partes y en el total (pero queda marcada no seleccionable)', () => {
    const res = brazoAccessories({ ...filaBase, ret: 1 }, 'Húmedo');
    const ret = res.partes.find((p) => p.cod === 'ret')!;
    expect(ret.n).toBe(1);
    expect(ret.fija).toBe(true);
    expect(ret.leqUnit).toBe(6.71);
    expect(res.total).toBeCloseTo(6.71, 6);
    expect(textoResumenBrazo(res)).toContain('1 válvula retención');
  });

  it('leqOtros suma al total sin corrección y un código sin catálogo va a unk', () => {
    const res = brazoAccessories({ ...filaBase, leqOtros: 1.5, esp: 'ZZ' }, 'Húmedo', catDF);
    expect(res.unk).toEqual(['ZZ']);
    expect(res.total).toBeCloseTo(1.5, 6);
  });

  it('fila sin nada → vacio true y resumen vacío (el botón muestra «+ Agregar»)', () => {
    const res = brazoAccessories(filaBase, 'Húmedo', catDF);
    expect(res.vacio).toBe(true);
    expect(res.total).toBe(0);
    expect(textoResumenBrazo(res)).toBe('');
  });

  it('dn «auto» sin resolver o material sin C → total null (el detalle muestra «—»)', () => {
    const auto = brazoAccessories({ ...filaBase, dn: 'auto', c90: 1 }, 'Húmedo');
    expect(auto.total).toBeNull();
    expect(textoResumenBrazo(auto)).toBe('1 codo 90°');
    /* CPVC en seco no tiene C en el catálogo → sin corrección no hay total. */
    const cpvc = brazoAccessories({ ...filaBase, mat: 'CPVC SDR 13,5', c90: 1 }, 'Seco');
    expect(cpvc.total).toBeNull();
  });
});
