import { describe, expect, it } from 'vitest';
import { legacyHunter, legacyHunterQ } from '../waterDemand/legacyHunter.ts';
import { hunterCurva, hunterQ } from '../hunterCurve.ts';
import { tabulatedHunter } from '../waterDemand/tabulatedHunter.ts';
import { gastoMaximoProbableLps } from '../waterDemand/installedFlow.ts';
import {
  caudalSimultaneidadLps,
  coeficienteSimultaneidadEras,
} from '../waterDemand/simultaneousFlow.ts';
import { sumarCargas } from '../waterDemand/loadAggregation.ts';
import {
  calcularDemandaSuministro,
  evaluarTramoTabulado,
} from '../waterDemand/demandCalculation.ts';
import { PERFILES_DEMANDA, perfilDemandaDe } from '../waterDemand/demandProfiles.ts';
import { caudalSanitarioLps, caudalSanitarioQ } from '../waterDemand/sanitaryFlow.ts';
import { caudalVentilacionLps } from '../waterDemand/ventilationFlow.ts';
import { caudalBombaARLps } from '../waterDemand/wastewaterPump.ts';
import { caudalHunterLPS } from '../calcSanitaryCore.ts';
import { calcsDe, INPUTS_DEFAULT } from '../../components/pumpARCalcs.ts';
import { demandaSuministroViva, descripcionDemanda } from '../waterDemand/demandLive.ts';
import { TABLA_BO_TANQUE, TABLA_BO_VALVULA } from '../waterDemand/boliviaTables.ts';
import { TABLA_PE_TANQUE, TABLA_PE_VALVULA } from '../waterDemand/peruTables.ts';

describe('waterDemand: legado preservado (paridad con curva histórica)', () => {
  it('legacyHunter congela los valores de hunterCurve.test', () => {
    expect(legacyHunter(60)).toBeCloseTo(1.941148, 5);
    expect(legacyHunter(40)).toBeCloseTo(1.468913, 5);
    expect(legacyHunter(240)).toBeCloseTo(4.522122, 5);
    expect(legacyHunter(1000)).toBeCloseTo(13.195678, 5);
    expect(legacyHunter(0)).toBe(0);
    expect(legacyHunter(-5)).toBe(0);
    expect(legacyHunterQ(100)).toBe(2.758);
  });

  it('hunterCurve delega en el legado sin cambiar números', () => {
    for (const n of [1, 40, 60, 239, 240, 241, 500, 1000]) {
      expect(hunterCurva(n)).toBe(legacyHunter(n));
      expect(hunterQ(n)).toBe(legacyHunterQ(n));
    }
  });
});

describe('waterDemand: interpolación tabulada', () => {
  const tabla = [
    { uc: 0, qLps: 0 },
    { uc: 100, qLps: 2.7 },
    { uc: 200, qLps: 4.0 },
  ];

  it('exacto, intermedio y extremos', () => {
    expect(tabulatedHunter(tabla, 100)).toBeCloseTo(2.7, 10);
    expect(tabulatedHunter(tabla, 50)).toBeCloseTo(1.35, 10);
    expect(tabulatedHunter(tabla, 150)).toBeCloseTo(3.35, 10);
    expect(tabulatedHunter(tabla, 0)).toBe(0);
  });

  it('fuera de dominio: por encima del máximo -> null (sin extrapolación)', () => {
    expect(tabulatedHunter(tabla, 201)).toBeNull();
  });

  it('tabla inválida lanza (UC no creciente, filas insuficientes)', () => {
    expect(() => tabulatedHunter([{ uc: 0, qLps: 0 }], 1)).toThrow();
    expect(() =>
      tabulatedHunter(
        [
          { uc: 0, qLps: 0 },
          { uc: 0, qLps: 1 },
        ],
        1,
      ),
    ).toThrow();
  });
});

describe('waterDemand: gasto instalado (Chile) y simultaneidad (EC/AR)', () => {
  it('QMP = 1.7391·QI^0.6891 en L/min, convertido a L/s', () => {
    expect(gastoMaximoProbableLps(0)).toBe(0);
    expect(gastoMaximoProbableLps(100)).toBeCloseTo((1.7391 * Math.pow(100, 0.6891)) / 60, 10);
    expect(() => gastoMaximoProbableLps(-1)).toThrow();
  });

  it('ERAS: K = Kc·a con Kc = 1/√(n−2) impreso (inconsistencia documentada, sin corregir)', () => {
    expect(coeficienteSimultaneidadEras(4, 1)).toBeCloseTo(1 / Math.sqrt(2), 10);
    expect(coeficienteSimultaneidadEras(4, 2)).toBeCloseTo(2 / Math.sqrt(2), 10);
    // tal como está impreso: n=3 da Kc=1 (el texto dice Kc<1) y n=2 no es calculable
    expect(coeficienteSimultaneidadEras(3, 1)).toBe(1);
    expect(coeficienteSimultaneidadEras(2, 1)).toBeNull();
    // decrece con n
    expect(coeficienteSimultaneidadEras(10, 1)!).toBeLessThan(coeficienteSimultaneidadEras(9, 1)!);
  });

  it('Q = k·Σqᵢ sin inventar k', () => {
    expect(caudalSimultaneidadLps([1, 2], 0.5)).toBe(1.5);
    expect(() => caudalSimultaneidadLps([1], 0)).toThrow();
    expect(() => caudalSimultaneidadLps([1], 1.5)).toThrow();
    expect(() => caudalSimultaneidadLps([-1], 0.5)).toThrow();
  });
});

describe('waterDemand: acumulación de cargas sin cruzar UC/UD', () => {
  it('suma por red y cuenta tanque/válvula', () => {
    const { suministro, sanitaria } = sumarCargas([
      { cantidad: 2, ucAf: 1, ud: 1, tipoDescarga: 'tanque' },
      { cantidad: 1, ucAc: 2, ud: 3, tipoDescarga: 'valvula', gastoInstaladoLmin: 10 },
    ]);
    expect(suministro.ucAf).toBe(2);
    expect(suministro.ucAc).toBe(2);
    expect(suministro.gastoInstaladoLmin).toBe(10);
    expect(suministro.cantidadTanques).toBe(2);
    expect(suministro.cantidadValvulas).toBe(1);
    expect(sanitaria.ud).toBe(5);
    expect(sanitaria.cantidadAparatos).toBe(3);
  });

  it('carga inválida lanza (negativo, cantidad no entera)', () => {
    expect(() => sumarCargas([{ cantidad: 1, ucAf: -1 }])).toThrow();
    expect(() => sumarCargas([{ cantidad: 1.5, ucAf: 1 }])).toThrow();
  });
});

describe('waterDemand: perfiles por país y cálculo', () => {
  it('6 países con su método; CO/PE/BO tabulado pendiente, CL instalado, EC/AR simultaneidad', () => {
    expect(PERFILES_DEMANDA).toHaveLength(6);
    expect(perfilDemandaDe('CO').metodo).toBe('tabulado');
    expect(perfilDemandaDe('Perú').metodo).toBe('tabulado');
    expect(perfilDemandaDe('Chile').metodo).toBe('gasto-instalado');
    expect(perfilDemandaDe('EC').metodo).toBe('simultaneidad');
    expect(perfilDemandaDe('AR').metodo).toBe('simultaneidad');
    expect(perfilDemandaDe('XX').metodo).toBe('legado');
    for (const p of PERFILES_DEMANDA) {
      expect(p.referencia.length).toBeGreaterThan(0);
    }
  });

  it('tabulado sin tabla -> null + aviso (nunca número inventado); con tabla calcula', () => {
    const carga = {
      ucAf: 50,
      ucAc: 0,
      ucCombinada: 0,
      gastoInstaladoLmin: 0,
      caudalInstaladoLps: 0,
      caudalContinuoLps: 0,
      cantidadAparatos: 1,
      cantidadTanques: 0,
      cantidadValvulas: 0,
    };
    const sin = calcularDemandaSuministro(perfilDemandaDe('CO'), carga);
    expect(sin.qLps).toBeNull();
    expect(sin.aviso).toBeTruthy();
    const con = calcularDemandaSuministro(perfilDemandaDe('CO'), carga, {
      tabla: [
        { uc: 0, qLps: 0 },
        { uc: 100, qLps: 2.7 },
      ],
    });
    expect(con.qLps).toBeCloseTo(1.35, 10);
  });

  it('Chile usa gasto instalado; EC exige k', () => {
    const base = {
      ucAf: 0,
      ucAc: 0,
      ucCombinada: 0,
      gastoInstaladoLmin: 100,
      caudalInstaladoLps: 2,
      caudalContinuoLps: 0,
      cantidadAparatos: 1,
      cantidadTanques: 0,
      cantidadValvulas: 0,
    };
    expect(calcularDemandaSuministro(perfilDemandaDe('CL'), base).qLps).toBeCloseTo(
      gastoMaximoProbableLps(100),
      10,
    );
    expect(calcularDemandaSuministro(perfilDemandaDe('EC'), base).qLps).toBeNull();
    expect(
      calcularDemandaSuministro(perfilDemandaDe('EC'), base, { kSimultaneidad: 0.5 }).qLps,
    ).toBe(1);
  });
});

describe('waterDemand: compatibilidad de proyectos', () => {
  it('sin datos por aparato el país conserva el método legado y sus números', () => {
    for (const pais of ['CO', 'PE', 'BO', 'CL', 'EC', 'AR', 'Perú', 'Bolivia', undefined]) {
      for (const red of ['af', 'ac', 'combinada'] as const) {
        for (const uc of [0, 6, 239, 240, 241, 1000, 1001, 4001]) {
          const r = demandaSuministroViva(pais, uc, red);
          expect(r.metodo).toBe('legado');
          expect(r.qLps).toBe(legacyHunter(uc));
          expect(r.referencia).toContain('v1');
          if (pais) expect(r.aviso).toBeTruthy();
        }
      }
    }
  });

  it('evalúa las descargas por tramo y red sin trasladar la carga de agua caliente', () => {
    const catalogo = {
      san: { ucAf: 3, ucAc: 1, tipoDescarga: 'tanque' },
      flu: { ucAf: 6, ucAc: 0, tipoDescarga: 'valvula' },
      incompleto: { ucAf: 6 },
    } as const;
    const pe = perfilDemandaDe('PE');
    const evaluar = (fixtures: Record<string, number>) =>
      evaluarTramoTabulado(pe, { fixtures }, catalogo, 'af');
    expect(evaluar({ san: 2 }).qLps).toBe(0.25);
    expect(evaluar({ flu: 1 }).qLps).toBe(0.94);
    expect(evaluarTramoTabulado(pe, { fixtures: { san: 6, flu: 1 } }, catalogo, 'ac').qLps).toBe(
      0.25,
    );
    for (const r of [
      evaluar({ san: 2, flu: 1 }),
      evaluar({ san: 1, incompleto: 1 }),
      evaluar({ otro: 1 }),
    ]) {
      expect(r.qLps).toBeNull();
      expect(r.aviso).toBeTruthy();
    }
  });
});

describe('waterDemand: demanda viva migra al método nacional con datos', () => {
  it('Perú: inodoro de tanque usa la tabla del RNE', () => {
    const r = demandaSuministroViva('PE', 120, 'af', { tanques: 1 });
    expect(r.metodo).toBe('tabulado');
    expect(r.referencia).toContain('IS.010');
    expect(r.qLps).toBe(tabulatedHunter(TABLA_PE_TANQUE, 120));
    expect(r.qLps).toBe(1.83);
    expect(r.aviso).toBeUndefined();
  });

  it('Perú: la válvula usa su columna (misma UC, otro Q)', () => {
    expect(demandaSuministroViva('PE', 120, 'af', { valvulas: 1 }).qLps).toBe(
      tabulatedHunter(TABLA_PE_VALVULA, 120),
    );
  });

  it('Bolivia: tanque usa la Tabla 1.10', () => {
    expect(demandaSuministroViva('BO', 240, 'af', { tanques: 1 }).qLps).toBe(2.53);
  });

  it('descarga desconocida o mixta → legado con aviso', () => {
    for (const ctx of [undefined, {}, { tanques: 1, valvulas: 1 }]) {
      const r = demandaSuministroViva('PE', 120, 'af', ctx);
      expect(r.metodo).toBe('legado');
      expect(r.qLps).toBe(legacyHunter(120));
      expect(r.aviso).toBeTruthy();
    }
  });

  it('CO sin tabla → legado con aviso de la NTC pendiente', () => {
    const r = demandaSuministroViva('CO', 120, 'af', { tanques: 1 });
    expect(r.metodo).toBe('legado');
    expect(r.qLps).toBe(legacyHunter(120));
    expect(r.aviso).toContain('NTC 1500');
    expect(descripcionDemanda('CO')).toContain('NTC 1500');
  });

  it('Chile sin gasto instalado y EC/AR sin k → legado; con datos calculan', () => {
    for (const pais of ['CL', 'EC', 'AR']) {
      const r = demandaSuministroViva(pais, 60, 'af');
      expect(r.metodo).toBe('legado');
      expect(r.qLps).toBe(legacyHunter(60));
      expect(r.aviso).toBeTruthy();
    }
    expect(demandaSuministroViva('CL', 0, 'af', { gastoInstaladoLmin: 100 }).qLps).toBeCloseTo(
      gastoMaximoProbableLps(100),
      10,
    );
    expect(
      demandaSuministroViva('EC', 0, 'af', { caudalInstaladoLps: 2, kSimultaneidad: 0.5 }).qLps,
    ).toBe(1);
  });

  it('proyecto sin país → idéntico al actual (legado, sin aviso)', () => {
    for (const red of ['af', 'ac', 'combinada'] as const) {
      for (const uc of [0, 6, 239, 240, 241, 1000]) {
        const r = demandaSuministroViva(undefined, uc, red);
        expect(r.metodo).toBe('legado');
        expect(r.qLps).toBe(legacyHunter(uc));
        expect(r.referencia).toBe('Hunter histórico v1');
        expect(r.aviso).toBeUndefined();
      }
    }
  });
});

describe('waterDemand: tablas oficiales transcritas (BO RENISDA, PE IS.010)', () => {
  it('Bolivia Tabla 1.10: puntos oficiales tanque y válvula', () => {
    expect(tabulatedHunter(TABLA_BO_TANQUE, 10)).toBe(0.3);
    expect(tabulatedHunter(TABLA_BO_TANQUE, 240)).toBe(2.53);
    expect(tabulatedHunter(TABLA_BO_TANQUE, 500)).toBe(4.31);
    expect(tabulatedHunter(TABLA_BO_TANQUE, 1000)).toBe(7.18);
    expect(tabulatedHunter(TABLA_BO_VALVULA, 10)).toBe(0.97);
    expect(tabulatedHunter(TABLA_BO_VALVULA, 240)).toBe(3.37);
    expect(tabulatedHunter(TABLA_BO_VALVULA, 500)).toBe(4.88);
    expect(tabulatedHunter(TABLA_BO_VALVULA, 1000)).toBe(7.21);
    // límite documentado (shortcut): la tabla transcrita llega a 1000 UG
    expect(tabulatedHunter(TABLA_BO_TANQUE, 1001)).toBeNull();
  });

  it('Bolivia: respeta la columna y no sustituye la tabla al superar su límite', () => {
    const bo = perfilDemandaDe('BO');
    const tramo = (ucAf: number, tipoDescarga: 'tanque' | 'valvula') =>
      evaluarTramoTabulado(bo, { fixtures: { x: 1 } }, { x: { ucAf, tipoDescarga } }, 'af');
    expect(tramo(240, 'valvula').qLps).toBe(3.37);
    expect(tramo(240, 'tanque').qLps).toBe(2.53);
    expect(tramo(1000, 'tanque').qLps).toBe(7.18);
    expect(tramo(1001, 'tanque').qLps).toBeNull();
    expect(tramo(1001, 'tanque').aviso).toContain('máximo');
  });

  it('Perú Anexo 3: puntos oficiales y anomalía transcrita sin corregir', () => {
    expect(tabulatedHunter(TABLA_PE_TANQUE, 120)).toBe(1.83);
    expect(tabulatedHunter(TABLA_PE_VALVULA, 120)).toBe(2.72);
    expect(tabulatedHunter(TABLA_PE_TANQUE, 240)).toBe(2.75);
    expect(tabulatedHunter(TABLA_PE_VALVULA, 240)).toBe(3.65);
    expect(tabulatedHunter(TABLA_PE_TANQUE, 1000)).toBe(7.84);
    // desde 1100 UG el anexo no distingue tanque/válvula
    expect(tabulatedHunter(TABLA_PE_VALVULA, 1100)).toBe(8.27);
    // anomalía de la fuente: 10 -> 0,43 y 12 -> 0,38 (11 interpolado)
    expect(tabulatedHunter(TABLA_PE_TANQUE, 10)).toBe(0.43);
    expect(tabulatedHunter(TABLA_PE_TANQUE, 12)).toBe(0.38);
    expect(tabulatedHunter(TABLA_PE_TANQUE, 11)).toBeCloseTo(0.405, 10);
  });

  it('las cuatro tablas tienen UC estrictamente creciente', () => {
    for (const tabla of [TABLA_BO_TANQUE, TABLA_BO_VALVULA, TABLA_PE_TANQUE, TABLA_PE_VALVULA]) {
      for (let i = 1; i < tabla.length; i++) expect(tabla[i].uc).toBeGreaterThan(tabla[i - 1].uc);
    }
  });
});

describe('waterDemand: independencia de motores', () => {
  it('sanitario, ventilación y bomba usan su motor (paridad numérica con el legado hoy)', () => {
    for (const ud of [0, 30, 40, 120, 300]) {
      expect(caudalSanitarioLps(ud)).toBe(legacyHunter(ud));
      expect(caudalVentilacionLps(ud)).toBe(legacyHunter(ud));
      expect(caudalBombaARLps(ud)).toBe(+legacyHunter(ud).toFixed(2));
      expect(caudalHunterLPS(ud)).toBe(legacyHunter(ud));
    }
    expect(caudalSanitarioQ(100)).toBe(2.758);
  });

  it('pumpARCalcs.Qd sale del motor de bombeo (misma salida que antes del refactor)', () => {
    const r = calcsDe({ ...INPUTS_DEFAULT, hz: '3', lImp: '10', dImp: '2', etaB: '60' }, 120);
    expect(r.Qd).toBe(caudalBombaARLps(120));
    expect(r.Qd).toBe(+legacyHunter(120).toFixed(2)); // mismo número que la curva previa
  });

  it('cambiar el método de suministro no toca sanitario/ventilación/bomba', () => {
    const antes = [caudalSanitarioLps(80), caudalVentilacionLps(80), caudalBombaARLps(80)];
    // El suministro puede pasar a tabulado/instalado/simultaneidad sin tocar esos motores:
    const carga = {
      ucAf: 80,
      ucAc: 0,
      ucCombinada: 0,
      gastoInstaladoLmin: 50,
      caudalInstaladoLps: 1,
      caudalContinuoLps: 0,
      cantidadAparatos: 1,
      cantidadTanques: 0,
      cantidadValvulas: 0,
    };
    calcularDemandaSuministro(perfilDemandaDe('CL'), carga);
    calcularDemandaSuministro(perfilDemandaDe('EC'), carga, { kSimultaneidad: 0.5 });
    for (const pais of ['CO', 'PE', 'BO', 'CL', 'EC', 'AR']) {
      demandaSuministroViva(pais, 80, 'af');
      expect([caudalSanitarioLps(80), caudalVentilacionLps(80), caudalBombaARLps(80)]).toEqual(
        antes,
      );
    }
  });
});
