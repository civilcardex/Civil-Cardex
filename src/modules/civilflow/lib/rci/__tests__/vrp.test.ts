/**
 * Contrato del resolutor de VRP (Válvula Reductora de Presión): la fricción se obtiene de
 * la ficha del fabricante y se expresa UNA vez (Leq o ΔP), sin duplicar, sin extrapolar y
 * sin asumir pérdida 0 cuando falta el dato. El mínimo de regulación se comprueba aparte.
 */
import { describe, expect, it } from 'vitest';
import {
  VRP_VICTAULIC_867_DIF_MIN_REG_PSI,
  contarVrpEnEsp,
  leqTablaVictaulic,
  quitarUnaVrpDelEsp,
  resolverVrp,
} from '../vrp';

describe('resolverVrp · ficha del fabricante', () => {
  it('tabla Victaulic: 4" en acero → 9 m y J×9 psi; el mínimo de regulación va aparte', () => {
    const r = resolverVrp({
      modo: 'tablaVictaulic',
      dn: '4"',
      mat: 'Acero SCH 40',
      Q: 500,
      J: 0.2,
    });
    expect(r.leq).toBe(9);
    expect(r.dpFriccion).toBeCloseTo(1.8, 6);
    expect(r.difMinRegulacionPsi).toBe(VRP_VICTAULIC_867_DIF_MIN_REG_PSI);
    expect(r.pendiente).toBeUndefined();
  });

  it('no interpola entre tamaños ni aplica a materiales sin tabla: pendiente', () => {
    expect(leqTablaVictaulic('3"')).toBe(7);
    expect(leqTablaVictaulic('5"')).toBeNull();
    expect(
      resolverVrp({ modo: 'tablaVictaulic', dn: '5"', mat: 'Acero SCH 40', Q: 200, J: 0.1 })
        .pendiente,
    ).toBeTruthy();
    expect(
      resolverVrp({ modo: 'tablaVictaulic', dn: '4"', mat: 'CPVC', Q: 200, J: 0.1 }).pendiente,
    ).toBeTruthy();
  });

  it('punto de referencia con Qref = Q y ΔPref = 3 psi, J = 0,15 → 20 m y 3 psi (nunca 6)', () => {
    const r = resolverVrp({ modo: 'dp', dpRef: 3, qRef: 200, Q: 200, J: 0.15 });
    expect(r.leq).toBeCloseTo(20, 6);
    expect(r.dpFriccion).toBeCloseTo(3, 6);
  });

  it('caudal cero: no divide por J; la tabla se muestra con ΔP 0 y la inferida queda pendiente', () => {
    const tabla = resolverVrp({
      modo: 'tablaVictaulic',
      dn: '4"',
      mat: 'Acero SCH 40',
      Q: 0,
      J: 0,
    });
    expect(tabla.leq).toBe(9);
    expect(tabla.dpFriccion).toBe(0);
    const ref = resolverVrp({ modo: 'dp', dpRef: 3, qRef: 200, Q: 0, J: 0 });
    expect(ref.leq).toBeNull();
    expect(ref.pendiente).toBeTruthy();
  });

  it('datos faltantes o J nula → pendiente con motivo, jamás 0 silencioso', () => {
    expect(resolverVrp({ modo: '' }).pendiente).toBeTruthy();
    expect(resolverVrp({ modo: 'Leq' }).pendiente).toBeTruthy();
    expect(
      resolverVrp({ modo: 'tablaVictaulic', dn: '4"', mat: 'Acero SCH 40', Q: 300, J: null })
        .pendiente,
    ).toBeTruthy();
  });

  it('curva publicada: interpola dentro del rango y no extrapola fuera', () => {
    const curva = [
      { q: 100, dp: 5 },
      { q: 200, dp: 12 },
    ];
    const dentro = resolverVrp({ modo: 'curva', curva, Q: 150, J: 0.1 });
    expect(dentro.dpFriccion).toBeCloseTo(8.5, 6);
    expect(dentro.leq).toBeCloseTo(85, 6);
    expect(resolverVrp({ modo: 'curva', curva, Q: 300, J: 0.1 }).pendiente).toBeTruthy();
    expect(resolverVrp({ modo: 'curva', Q: 150, J: 0.1 }).pendiente).toBeTruthy();
  });

  it('L/D usa el diámetro interior: 100 × 100 mm → 10 m', () => {
    const r = resolverVrp({ modo: 'LD', valorLD: 100, idmm: 100, Q: 250, J: 0.1 });
    expect(r.leq).toBeCloseTo(10, 6);
    expect(r.dpFriccion).toBeCloseTo(1, 6);
  });

  it('L/D por defecto de la VRP (83): 8,98 m en 4″ y 5,44 m en 2½″', () => {
    expect(resolverVrp({ modo: 'LD', valorLD: 83, idmm: 108.2, Q: 500, J: 0.1 }).leq).toBeCloseTo(
      8.9806,
      3,
    );
    expect(resolverVrp({ modo: 'LD', valorLD: 83, idmm: 65.5, Q: 500, J: 0.1 }).leq).toBeCloseTo(
      5.4365,
      3,
    );
  });

  it('texto esp: cuenta y quita UNA VRP sin tocar el resto', () => {
    expect(contarVrpEnEsp('VA+2VRP')).toBe(2);
    expect(contarVrpEnEsp('')).toBe(0);
    expect(quitarUnaVrpDelEsp('VA+VRP')).toBe('VA');
    expect(quitarUnaVrpDelEsp('2VRP')).toBe('VRP');
    expect(quitarUnaVrpDelEsp('VRP')).toBe('');
    expect(quitarUnaVrpDelEsp('VA+DF')).toBe('VA+DF');
  });
});
