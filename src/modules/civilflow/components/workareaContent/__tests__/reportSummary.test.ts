import { describe, expect, it } from 'vitest';
import { construirItemsResumen, type ResumenInforme } from '../reportSummary.ts';

const normGate = (over: Partial<ResumenInforme['normGate']> = {}) => ({
  ok: true,
  label: '✓ Listo para descargar',
  color: 'var(--ok)',
  pendientes: [],
  revisiones: [],
  incumplimientos: [],
  referenciales: [],
  criterios: [],
  sinCobertura: [],
  ...over,
});

const base: ResumenInforme = {
  proy: { nombre: 'Torre', dir: 'Calle 1', uso: 'Mixto' },
  redesActivas: [{ lbl: 'Sanitaria' }, { lbl: 'Agua fría' }],
  normGate: normGate(),
  pisos: [{ n: 2 }, { n: 1 }],
  hasSan: false,
  hasLl: false,
  hasAf: false,
  hasAc: false,
  hasGas: false,
  hasEp: false,
  hasBom: false,
  hasRci: false,
  conDatosSanLength: 0,
  fallosSanLabs: [],
  conDatosLlLength: 0,
  bajantesLl: [],
  canalesLl: [],
  fallosLl: [],
  fallosBajLl: [],
  pisoDeBajLl: new Map(),
  fallosCanalLl: [],
  fallosCanalSinVerificar: [],
  fallosBajSinVerificar: [],
  llBajTable: null,
  tramosAfJ: [],
  fallosAf: [],
  sinVerificarAf: [],
  acometidaOk: true,
  okAF: false,
  tramosAcJ: [],
  fallosAc: [],
  sinVerificarAc: [],
  okAC: false,
  gasRowsCalc: [],
  fallosGas: [],
  alertasEp: null,
  alertasBomba: null,
  avisoRci: null,
  rciInf: null,
};

describe('construirItemsResumen', () => {
  it('arma datos generales con niveles ordenados (sin fila NORMATIVA)', () => {
    const rows = construirItemsResumen({
      ...base,
      normGate: normGate({
        ok: false,
        label: '✗ Revisar requisitos incumplidos',
        incumplimientos: ['CO-AF-1'],
        sinCobertura: ['XX-1'],
      }),
    });
    expect(rows.slice(0, 5)).toEqual([
      ['PROYECTO', 'Torre'],
      ['DIRECCIÓN', 'Calle 1'],
      ['USO', 'Mixto'],
      ['REDES/EQUIPOS', 'Sanitaria · Agua fría'],
      ['NIVELES', 'Piso 1 · Piso 2'],
    ]);
    expect(rows.some((r) => r[0] === 'NORMATIVA')).toBe(false);
  });

  it('solo agrega filas de redes activas y resume su estado', () => {
    const rows = construirItemsResumen({
      ...base,
      hasSan: true,
      conDatosSanLength: 1,
      hasLl: true,
      conDatosLlLength: 1,
      hasAf: true,
      tramosAfJ: [{ id: 'AF1', piso: 1 }],
      okAF: true,
      acometidaOk: false,
      hasAc: true,
      hasGas: true,
      gasRowsCalc: [{ id: 'G1' }],
      hasEp: true,
      alertasEp: [],
      hasBom: true,
      alertasBomba: null,
      hasRci: true,
      avisoRci: '◌ Sin calcular',
    });
    expect(rows.slice(5)).toEqual([
      ['SANITARIA', '✓ OK', []],
      ['AGUAS LLUVIAS', '✓ OK', []],
      ['AGUA FRÍA', '✗ Revisar', ['ACOMETIDA']],
      ['AGUA CALIENTE', '◌ Sin calcular', []],
      ['GAS', '✓ OK', []],
      ['EQUIPO PRESIÓN', '✓ OK', []],
      ['BOMBA AR', '◌ Sin calcular', []],
      ['CONTRA INCENDIO', '◌ Sin calcular', []],
    ]);
  });

  it('chip EQUIPO PRESIÓN: muestra los avisos del motor (no solo errores) y marca ⚠ si no hay errores', () => {
    const rows = construirItemsResumen({
      ...base,
      hasEp: true,
      alertasEp: [],
      avisosEp: ['⚠ Advertencia: Sin bomba de reserva.', 'ℹ Recomendación: Revise la Pred.'],
    });
    expect(rows.find((r) => r[0] === 'EQUIPO PRESIÓN')).toEqual([
      'EQUIPO PRESIÓN',
      '⚠ Revisar',
      ['⚠ Advertencia: Sin bomba de reserva.', 'ℹ Recomendación: Revise la Pred.'],
    ]);
  });

  it('propaga chips de fallo de una tabla ll y de tramos sin verificar', () => {
    const rows = construirItemsResumen({
      ...base,
      hasLl: true,
      conDatosLlLength: 1,
      llBajTable: {
        title: 'Bajantes',
        headers: ['Bajante', 'Chequeo'],
        rows: [['BAN1', 'No cumple']],
      },
      fallosBajLl: [{ id: 'B1', bajante: 'BAN1' }],
      pisoDeBajLl: new Map([['BAN1', 2]]),
      hasAf: true,
      tramosAfJ: [{ id: 'AF1', piso: 1 }],
      okAF: false,
      sinVerificarAf: [{ id: 'AF1', piso: 1 }],
    });
    expect(rows.find((r) => r[0] === 'AGUAS LLUVIAS')).toEqual([
      'AGUAS LLUVIAS',
      '✗ Revisar',
      ['BAN1-P2', 'BAN1'],
    ]);
    expect(rows.find((r) => r[0] === 'AGUA FRÍA')).toEqual([
      'AGUA FRÍA',
      '✗ Revisar',
      ['AF1-P1 (sin verificar)'],
    ]);
  });
});
