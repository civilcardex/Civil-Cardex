import { describe, expect, it } from 'vitest';
import { evaluarRegla, peorEstado } from '../evaluate.ts';
import { INVENTARIO_NORMATIVO, reglasSinInventario } from '../inventory.ts';
import { reglasPorPaisRed, REGLAS_NORMATIVAS } from '../rules.ts';

const regla = (id: string) => REGLAS_NORMATIVAS.find((r) => r.id === id)!;

describe('evaluación de reglas locales', () => {
  it('Perú DN 15: 1,90 m/s cumple y 2,20 falla; DN 20 a 2,20 cumple', () => {
    const r = regla('PE-AF-VMAX');
    expect(evaluarRegla(r, { valor: 1.9, dn: '0.5' }).estado).toBe('CUMPLE');
    const fallo = evaluarRegla(r, { valor: 2.2, dn: '0.5' });
    expect(fallo.estado).toBe('NO CUMPLE');
    expect(fallo.limite).toBe(1.9);
    expect(fallo.cita).toContain('IS.010');
    expect(evaluarRegla(r, { valor: 2.2, dn: '0.75' }).estado).toBe('CUMPLE');
  });

  it('Bolivia DN 15 en el límite y DN 32 sin fila queda pendiente', () => {
    const r = regla('BO-AF-VMAX');
    expect(evaluarRegla(r, { valor: 1.6, dn: 0.5 }).estado).toBe('CUMPLE');
    const sinFila = evaluarRegla(r, { valor: 2.0, dn: '1.25' });
    expect(sinFila.estado).toBe('PENDIENTE');
    expect(sinFila.faltan.join(' ')).toContain('1.25');
  });

  it('Perú sanitaria: DN 75 falla a 1,49 % y cumple a 1,50 %; DN 100 en 1,00 %', () => {
    const r = regla('PE-SAN-PEND');
    expect(evaluarRegla(r, { valor: 1.49, dn: '3' }).estado).toBe('NO CUMPLE');
    expect(evaluarRegla(r, { valor: 1.5, dn: '3' }).estado).toBe('CUMPLE');
    expect(evaluarRegla(r, { valor: 0.99, dn: '4' }).estado).toBe('NO CUMPLE');
    expect(evaluarRegla(r, { valor: 1.0, dn: '4' }).estado).toBe('CUMPLE');
  });

  it('Bolivia usa 2 % en desagüe y 1 % en pluviales, sin mezclar tablas', () => {
    expect(evaluarRegla(regla('BO-SAN-PEND'), { valor: 2 }).estado).toBe('CUMPLE');
    expect(evaluarRegla(regla('BO-SAN-PEND'), { valor: 1.9 }).estado).toBe('NO CUMPLE');
    expect(evaluarRegla(regla('BO-LL-PEND'), { valor: 1 }).estado).toBe('CUMPLE');
    expect(evaluarRegla(regla('BO-LL-PEND'), { valor: 0.9 }).estado).toBe('NO CUMPLE');
  });

  it('Presión de red y de aparato se evalúan por separado en Perú', () => {
    expect(evaluarRegla(regla('PE-AF-PRED'), { valor: 10 }).estado).toBe('CUMPLE');
    expect(evaluarRegla(regla('PE-AF-PRED'), { valor: 2 }).estado).toBe('NO CUMPLE');
    expect(evaluarRegla(regla('PE-AF-PAPARATO'), { valor: 2 }).estado).toBe('CUMPLE');
  });
});

describe('estados que NO son verdes', () => {
  it('referencia internacional conserva estado referencial aunque haya valor', () => {
    const c = evaluarRegla(regla('INT-NFPA13'), { valor: 1 });
    expect(c.estado).toBe('REFERENCIAL');
    expect(c.cita).toContain('NFPA 13');
  });

  it('supuesto editable y norma sin numeral quedan fuera de CUMPLE', () => {
    expect(evaluarRegla(regla('CL-LL-INTENSIDAD'), { valor: 100 }).estado).toBe('CRITERIO');
    expect(evaluarRegla(regla('CL-AF-PMAX-PEND'), { valor: 45 }).estado).toBe('PENDIENTE');
  });

  it('revisión manual espera evidencia; con ella se resuelve', () => {
    const r = regla('EC-RCI-VISTO');
    expect(evaluarRegla(r).estado).toBe('REVISION');
    expect(evaluarRegla(r, { evidencia: false }).faltan).toContain('evidencia registrada');
    expect(evaluarRegla(r, { evidencia: true }).estado).toBe('CUMPLE');
  });

  it('sin valor o fuera de ámbito no inventa cumplimiento', () => {
    const r = regla('PE-AF-VMAX');
    expect(evaluarRegla(r, { dn: '0.5' }).estado).toBe('PENDIENTE');
    expect(evaluarRegla(r, { valor: 9, dn: '0.5', aplica: false }).estado).toBe('NO APLICA');
  });

  it('el resumen elige el peor estado: incumplimiento > revisión > pendiente > referencial', () => {
    const mk = (estado: string) => ({ ...evaluarRegla(regla('PE-AF-PRED')), estado }) as never;
    expect(peorEstado([mk('REFERENCIAL'), mk('PENDIENTE'), mk('CUMPLE')])).toBe('PENDIENTE');
    expect(peorEstado([mk('CUMPLE'), mk('NO CUMPLE')])).toBe('NO CUMPLE');
    expect(peorEstado([mk('CUMPLE'), mk('REVISION')])).toBe('REVISION');
  });
});

describe('inventario regla → verificación', () => {
  it('toda regla tiene tabla, campo, entrada, verificación y prueba', () => {
    expect(reglasSinInventario()).toEqual([]);
    for (const fila of INVENTARIO_NORMATIVO) {
      expect(fila.tablas.length).toBeGreaterThan(0);
      expect(fila.campo.length).toBeGreaterThan(0);
      expect(fila.entradas.length).toBeGreaterThan(0);
      expect(fila.verificacion).toContain('evaluarRegla');
      expect(fila.prueba).toMatch(/test\.(ts|tsx)$/);
    }
  });

  it('país pendiente no devuelve reglas: no se aplica la matriz de otro país', () => {
    expect(reglasPorPaisRed(null, 'af')).toEqual([]);
  });
});
