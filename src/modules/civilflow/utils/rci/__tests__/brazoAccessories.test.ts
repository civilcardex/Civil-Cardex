/**
 * Test del resumen de accesorios del brazo (brazoAccessories): los números deben cuadrar con
 * la misma matemática del cálculo (LEQ × cfOf(C) × (id/ref40)^4.87 + especiales).
 * Ej: 1 codo 90° + 1 tee en 4" acero húmedo → (3,05 + 6,10) × 1 = 9,15 m.
 */
import { describe, expect, it } from 'vitest';
import type { EspAcc } from '../../../lib/rci/types.ts';
import { brazoAccessories } from '../rowsModel/brazoAccessories.ts';

/** Fila mínima: Ø 4" en acero SCH 40 (id = ref40 → sin factor de diámetro) sin accesorios. */
const filaBase = {
  dn: '4"',
  dnUsado: null,
  mat: 'Acero SCH 40',
  esp: '',
};

/** Catálogo mínimo para los especiales (solo lo que cada test necesita). */
const catDF: EspAcc[] = [{ cod: 'DF', nombre: '', modo: 'LD', valor: 10, qref: '' }];

describe('brazoAccessories', () => {
  it('1 codo 90° + 1 tee en 4" acero húmedo → Leq (3,05+6,10)×1 = 9,15 m y dos accesorios visibles', () => {
    const res = brazoAccessories({ ...filaBase, c90: 1, tee: 1 }, 'Húmedo');
    expect(res.total).toBeCloseTo(3.05 + 6.1, 6);
    expect(res.partes).toEqual([
      { nombre: 'codo 90°', n: 1 },
      { nombre: 'tee giro', n: 1 },
    ]);
    expect(res.vacio).toBe(false);
  });

  it('tee de paso recto (teePaso): se cuenta por ramal en la columna, con su Leq de tee', () => {
    /* Ped. usuario: intersección compartida → una tee por ramal en la columna. La fila no
     * carga tee en fila.tee (la paga el que gira), pero el resumen la lista y suma su Leq. */
    const res = brazoAccessories({ ...filaBase, teePaso: true }, 'Húmedo');
    expect(res.partes).toEqual([{ nombre: 'tee giro', n: 1 }]);
    expect(res.total).toBeCloseTo(6.1, 6);
    expect(res.vacio).toBe(false);
    /* Con tee ya cargada no se duplica. */
    const conTee = brazoAccessories({ ...filaBase, tee: 1, teePaso: true }, 'Húmedo');
    expect(conTee.partes).toEqual([{ nombre: 'tee giro', n: 1 }]);
    expect(conTee.total).toBeCloseTo(6.1, 6);
  });

  it('sistema seco (C=100) corrige por cfOf: 9,15 × 0,713 = 6,52 m', () => {
    const res = brazoAccessories({ ...filaBase, c90: 1, tee: 1 }, 'Seco');
    expect(res.total).not.toBeNull();
    expect(res.total!).toBeCloseTo((3.05 + 6.1) * 0.713, 6);
  });

  it('esp «DF» con catálogo LD 10 → parte «1 detector de flujo» con L/D × diámetro interior', () => {
    /* 4" SCH 40: diámetro interior 102,26 mm → LD 10 → 10 × 102,26/1000 = 1,0226 m. */
    const res = brazoAccessories({ ...filaBase, esp: 'DF' }, 'Húmedo', catDF);
    expect(res.partes).toEqual([{ nombre: 'detector de flujo', n: 1 }]);
    expect(res.total).toBeCloseTo(1.0226, 6);
  });

  it('ret guardada aparece en partes y en el total', () => {
    const res = brazoAccessories({ ...filaBase, ret: 1 }, 'Húmedo');
    expect(res.partes).toEqual([{ nombre: 'v. retención (cheque)', n: 1 }]);
    expect(res.total).toBeCloseTo(6.71, 6);
  });

  it('leqOtros guardada (solo lectura, H-17): sin accesorios ya no es «vacío» y suma metros directos al total', () => {
    /* Como en hydraulics: leqOtros entra sin corrección cfOf ni diámetro. */
    const solo = brazoAccessories({ ...filaBase, leqOtros: 2.5 }, 'Húmedo', catDF);
    expect(solo.partes).toEqual([]);
    expect(solo.vacio).toBe(false);
    expect(solo.total).toBeCloseTo(2.5, 6);
    /* Con accesorios estándar: (3,05) × 1 + 2,5 = 5,55 m. */
    const conCodo = brazoAccessories({ ...filaBase, c90: 1, leqOtros: 2.5 }, 'Húmedo', catDF);
    expect(conCodo.total).toBeCloseTo(3.05 + 2.5, 6);
    /* leqOtros 0 o ausente no marca nada (el vacío sigue vacío). */
    expect(brazoAccessories({ ...filaBase, leqOtros: 0 }, 'Húmedo', catDF).vacio).toBe(true);
    expect(brazoAccessories({ ...filaBase, leqOtros: null }, 'Húmedo', catDF).vacio).toBe(true);
    /* Y en seco la adicional NO se corrige por cfOf: 9,15 × 0,713 + 2,5. */
    const seco = brazoAccessories({ ...filaBase, c90: 1, tee: 1, leqOtros: 2.5 }, 'Seco');
    expect(seco.total).toBeCloseTo((3.05 + 6.1) * 0.713 + 2.5, 6);
  });

  it('un código sin catálogo queda fuera de las partes y sin total propio (la Leq sale del dibujo, sin extras manuales)', () => {
    const res = brazoAccessories({ ...filaBase, esp: 'ZZ' }, 'Húmedo', catDF);
    expect(res.partes).toEqual([]);
    expect(res.total).toBeCloseTo(0, 6);
  });

  it('fila sin nada → vacio true y lista vacía', () => {
    const res = brazoAccessories(filaBase, 'Húmedo', catDF);
    expect(res.vacio).toBe(true);
    expect(res.total).toBe(0);
    expect(res.partes).toEqual([]);
  });

  it('dn «auto» sin resolver o material sin C → total null (el detalle muestra «—»)', () => {
    const auto = brazoAccessories({ ...filaBase, dn: 'auto', c90: 1 }, 'Húmedo');
    expect(auto.total).toBeNull();
    expect(auto.partes).toEqual([{ nombre: 'codo 90°', n: 1 }]);
    /* CPVC en seco no tiene C en el catálogo → sin corrección no hay total. */
    const cpvc = brazoAccessories({ ...filaBase, mat: 'CPVC SDR 13,5', c90: 1 }, 'Seco');
    expect(cpvc.total).toBeNull();
  });
});
