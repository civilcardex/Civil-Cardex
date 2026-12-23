import { describe, expect, it } from 'vitest';
import {
  estadoDescarga,
  evaluarElegibilidadDescarga,
  type ElegibilidadInforme,
} from '../reportEligibility.ts';

const base: ElegibilidadInforme = {
  hasCheckedNet: true,
  hasSan: false,
  conDatosSan: [],
  fallosSanLabs: [],
  hasLl: false,
  conDatosLl: [],
  bajantesLl: [],
  canalesLl: [],
  fallosLl: [],
  fallosBajLl: [],
  fallosCanalLl: [],
  canalSinVerificarHay: false,
  bajSinVerificarHay: false,
  hasAf: false,
  okAF: false,
  acometidaOk: true,
  hasAc: false,
  okAC: false,
  hasGas: false,
  fallosGas: [],
  hasEp: false,
  alertasEp: null,
  hasBom: false,
  alertasBomba: null,
  avisoRci: null,
  hasRci: false,
  rciInf: null,
  normGateOk: true,
};

describe('evaluarElegibilidadDescarga (allOk)', () => {
  it('sin redes chequeadas no habilita la descarga', () => {
    expect(evaluarElegibilidadDescarga(base)).toBe(true);
    expect(evaluarElegibilidadDescarga({ ...base, hasCheckedNet: false })).toBe(false);
  });

  it('una red activa sin elementos calculados bloquea; inactiva no aporta tablas', () => {
    expect(evaluarElegibilidadDescarga({ ...base, hasSan: true })).toBe(false);
    expect(
      evaluarElegibilidadDescarga({ ...base, hasSan: true, conDatosSan: [{ id: 'T1' }] }),
    ).toBe(true);
    expect(evaluarElegibilidadDescarga({ ...base, hasSan: false, fallosSanLabs: ['T1-P1'] })).toBe(
      false,
    );
  });

  it('lluvias exige datos propios solo con hasLl y canal sin verificar bloquea', () => {
    expect(evaluarElegibilidadDescarga({ ...base, hasLl: true })).toBe(false);
    expect(
      evaluarElegibilidadDescarga({
        ...base,
        hasLl: true,
        canalesLl: [{ id: 'C1' }],
      }),
    ).toBe(true);
    expect(
      evaluarElegibilidadDescarga({
        ...base,
        hasLl: true,
        canalesLl: [{ id: 'C1' }],
        canalSinVerificarHay: true,
      }),
    ).toBe(false);
  });

  it('acometida, normativa y aviso RCI bloquean siempre', () => {
    expect(evaluarElegibilidadDescarga({ ...base, acometidaOk: false })).toBe(false);
    expect(evaluarElegibilidadDescarga({ ...base, normGateOk: false })).toBe(false);
    expect(evaluarElegibilidadDescarga({ ...base, avisoRci: 'RCI pendiente' })).toBe(false);
  });

  it('ep, bom y rci: ausencia de datos no bloquea, fallos sí', () => {
    expect(evaluarElegibilidadDescarga({ ...base, hasEp: true, alertasEp: null })).toBe(true);
    expect(evaluarElegibilidadDescarga({ ...base, hasEp: true, alertasEp: ['EP'] })).toBe(false);
    expect(evaluarElegibilidadDescarga({ ...base, hasBom: true, alertasBomba: null })).toBe(true);
    expect(evaluarElegibilidadDescarga({ ...base, hasBom: true, alertasBomba: ['BOM'] })).toBe(
      false,
    );
    expect(evaluarElegibilidadDescarga({ ...base, hasRci: true, rciInf: null })).toBe(true);
    expect(
      evaluarElegibilidadDescarga({ ...base, hasRci: true, rciInf: { fallos: ['RCI'] } }),
    ).toBe(false);
  });
});

describe('estadoDescarga', () => {
  const normGate = {
    ok: true,
    label: '✓ Listo para descargar',
    color: 'var(--ok)',
    sinCobertura: [] as string[],
  };

  it('sin redes muestra guion neutro', () => {
    expect(estadoDescarga({ hasCheckedNet: false, normGate, allOk: false })).toEqual({
      estadoLabel: '—',
      estadoColor: 'var(--txt3)',
    });
  });

  it('gate normativo roto manda su etiqueta y color', () => {
    expect(
      estadoDescarga({
        hasCheckedNet: true,
        normGate: {
          ...normGate,
          ok: false,
          label: '✗ Revisar requisitos incumplidos',
          color: 'var(--err)',
        },
        allOk: false,
      }),
    ).toEqual({
      estadoLabel: '✗ Revisar requisitos incumplidos',
      estadoColor: 'var(--err)',
    });
  });

  it('distingue listo, cobertura local y redes con errores', () => {
    expect(estadoDescarga({ hasCheckedNet: true, normGate, allOk: true })).toEqual({
      estadoLabel: '✓ Listo para descargar',
      estadoColor: 'var(--ok)',
    });
    expect(
      estadoDescarga({
        hasCheckedNet: true,
        normGate: { ...normGate, sinCobertura: ['XX'] },
        allOk: true,
      }),
    ).toEqual({
      estadoLabel: '◌ Descarga disponible; revisar cobertura local',
      estadoColor: 'var(--warn)',
    });
    expect(estadoDescarga({ hasCheckedNet: true, normGate, allOk: false })).toEqual({
      estadoLabel: '✗ Revisar redes con errores',
      estadoColor: 'var(--err)',
    });
  });
});
