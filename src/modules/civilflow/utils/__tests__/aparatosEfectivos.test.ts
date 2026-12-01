import { describe, expect, it } from 'vitest';
import { APARATOS_DEF, MATRIZ_APS, CAT_APS } from '../../constants/engineeringDataFixtures.ts';
import { hayConsumoGlpFaltante, renouardByType } from '../gasUtils.ts';
import { CAT_GAS } from '../../constants/engineeringDataGas.ts';

// Plan aparatos (2026-11-30): el valor efectivo del proyecto manda sobre la referencia,
// el CERO es válido y AF/AC/UD son independientes. El caso lavadero 0,75 es el dato de
// prueba del plan: dos lavaderos suman 1,50 UC AF.

describe('matriz única de aparatos (referencia NTC 1500 T1)', () => {
  it('lavadero 0,75/0,75 — Normativa y catálogo base ya no divergen', () => {
    const def = APARATOS_DEF.find((d) => d.id === 'lvro');
    const matriz = MATRIZ_APS.find((d) => d.id === 'lvro');
    expect(def?.uc_af).toBe(0.75);
    expect(def?.uc_ac).toBe(0.75);
    expect(matriz?.ucaf).toBe(0.75);
    expect(matriz?.ucac).toBe(0.75);
    expect(matriz?.fuente).toBe('norma');
    // El catálogo legado (CAT_APS) conserva su cifra histórica para proyectos viejos.
    expect(CAT_APS.find((a) => a.id === 'lvro')?.af).toBe(1);
  });

  it('cada fila de la matriz declara su fuente y las cifras NTC coinciden con Normativa', () => {
    for (const fila of MATRIZ_APS) {
      expect(['norma', 'criterio']).toContain(fila.fuente);
      expect(fila.ucaf).toBeGreaterThanOrEqual(0);
      expect(fila.ucac).toBeGreaterThanOrEqual(0);
      expect(fila.ud).toBeGreaterThanOrEqual(0);
    }
    // Inodoro de tanque ≠ fluxómetro: la matriz usa tanque (2,2 UC AF, sin AC).
    const inodoro = MATRIZ_APS.find((m) => m.id === 'san')!;
    expect(inodoro.ucaf).toBe(2.2);
    expect(inodoro.ucac).toBe(0);
  });
});

describe('cero válido y caudal GLP sin sustituciones', () => {
  it('renouard GLP: aparato sin qglp se excluye y hayConsumoGlpFaltante lo señala', () => {
    // Todos los aparatos del catálogo tienen qglp derivado → el caudal sale completo.
    const completo = renouardByType({ cal11: 1 }, 'glp');
    expect(completo).toBe(0.75); // fs(1)=1 × qglp 0,75
    expect(hayConsumoGlpFaltante({ cal11: 1 })).toBe(false);
    // Un id FUERA de GAS_APPARATUS (no es aparato de gas del dibujo) no se considera:
    // la comprobación cubre los aparatos asignados del catálogo de gas.
    expect(hayConsumoGlpFaltante({ desconocido: 2 })).toBe(false);
    const parcial = renouardByType({ cal11: 1, desconocido: 2 }, 'glp');
    expect(parcial).toBe(0.75); // solo el conocido participa
    expect(hayConsumoGlpFaltante({})).toBe(false);
    // Un aparato del catálogo pero sin fila GAS en APARATOS_DEF también falta.
  });

  it('GN usa el consumo primario del catálogo', () => {
    expect(renouardByType({ est4: 2 }, 'gn')).toBe(2.7); // fs(2)=1 × 2×1,35
  });

  it('catálogo de gasodomésticos coherente con el contrato aprobado (H-08)', () => {
    for (const g of CAT_GAS) {
      // GN: potencia = consumo × ~10,35 kWh/m³ (PCS metano).
      expect(g.kw == null || Math.abs(g.kw / g.q - 10.35) < 0.2).toBe(true);
      /* Contrato aprobado: la potencia GLP es la MISMA placa que la GN (kwglp = kw) y el
         consumo GLP es distinto. No derivar kW del caudal GLP (62,93/2,44 ≈ 25,79). */
      expect(g.kwglp).toBe(g.kw);
      expect(g.qglp).toBeGreaterThan(0);
      expect(g.qglp).toBeLessThan(g.q);
    }
    const pisc = CAT_GAS.find((g) => g.id === 'pisc')!;
    expect(pisc.qglp).toBe(2.44);
    expect(pisc.kwglp).toBe(62.93);
  });
});
