import { describe, it, expect } from 'vitest';
import {
  prepararAsignacionPiso,
  prepararStamp,
  prepararUpdatePlan,
} from '../planConfigurationUpdate.ts';
import type { CalibrationData, PlanCalibFuente } from '../plansTabCalibration.ts';

// Preparación de datos de PlansTab al asignar piso y guardar calibración: siembra con
// origen null, payload de la meta (scale por 100, calGlobal forzado) y stamp con ?? 0.

const globalCal: CalibrationData = {
  origen: { x_px: 10, y_px: 20 },
  scaleM: 0.5,
  factorX: 0.51,
  factorY: 0.49,
  calGlobal: true,
  definedScale: 0.5,
};

const cal = (over: Partial<CalibrationData> = {}): CalibrationData => ({
  origen: null,
  scaleM: 0.5,
  factorX: 0.5,
  factorY: 0.5,
  calGlobal: null,
  definedScale: 0.5,
  ...over,
});

const plan = (over: Partial<PlanCalibFuente> = {}): PlanCalibFuente => ({
  id: 7,
  ...over,
});

describe('prepararAsignacionPiso', () => {
  it('con globalCal y sin origen propio -> necesita origen y siembra escala global con origen null', () => {
    const out = prepararAsignacionPiso({
      planId: 7,
      globalCal,
      calData: {},
      plans: [plan({ origen: null })],
    });
    expect(out.necesitaOrigen).toBe(true);
    expect(out.calDataSembrada).toEqual({
      origen: null,
      scaleM: 0.5,
      factorX: 0.51,
      factorY: 0.49,
      calGlobal: null,
      definedScale: 0.5,
    });
  });

  it('sin globalCal no siembra nada', () => {
    expect(
      prepararAsignacionPiso({ planId: 7, globalCal: null, calData: {}, plans: [plan()] }),
    ).toEqual({ necesitaOrigen: false, calDataSembrada: null });
  });

  it('origen ya presente en calData -> no necesita origen', () => {
    const out = prepararAsignacionPiso({
      planId: 7,
      globalCal,
      calData: { 7: cal({ origen: { x_px: 1, y_px: 2 } }) },
      plans: [plan({ origen: null })],
    });
    expect(out).toEqual({ necesitaOrigen: false, calDataSembrada: null });
  });

  it('origen null sembrado en calData NO cuenta como propio (reintento idempotente)', () => {
    const out = prepararAsignacionPiso({
      planId: 7,
      globalCal,
      calData: { 7: cal({ origen: null }) },
      plans: [plan({ origen: null })],
    });
    expect(out.necesitaOrigen).toBe(true);
    expect(out.calDataSembrada?.origen).toBeNull();
  });

  it('origen ya presente en la meta del plan (plans) -> no necesita origen', () => {
    const out = prepararAsignacionPiso({
      planId: 7,
      globalCal,
      calData: { 7: cal({ origen: null }) },
      plans: [plan({ origen: { x_px: 3, y_px: 4 } })],
    });
    expect(out).toEqual({ necesitaOrigen: false, calDataSembrada: null });
  });

  it('plano ausente de plans: solo manda calData', () => {
    const out = prepararAsignacionPiso({
      planId: 99,
      globalCal,
      calData: {},
      plans: [plan({ id: 7, origen: { x_px: 1, y_px: 1 } })],
    });
    expect(out.necesitaOrigen).toBe(true);
  });
});

describe('prepararUpdatePlan', () => {
  const config: CalibrationData & { planId: number } = {
    planId: 7,
    origen: { x_px: 10, y_px: 20 },
    scaleM: 0.5,
    factorX: 0.51,
    factorY: 0.49,
    calGlobal: false,
    definedScale: 0.5,
  };

  it('scale = scaleM*100, conserva origen/factores y fuerza calGlobal true', () => {
    expect(prepararUpdatePlan(config)).toEqual({
      scale: 50,
      origen: { x_px: 10, y_px: 20 },
      factorX: 0.51,
      factorY: 0.49,
      calGlobal: true,
      definedScale: 0.5,
    });
  });

  it('sin scaleM la escala cae a 100 (también con 0)', () => {
    expect(prepararUpdatePlan({ ...config, scaleM: null }).scale).toBe(100);
    expect(prepararUpdatePlan({ ...config, scaleM: 0 }).scale).toBe(100);
    expect(prepararUpdatePlan({ ...config, scaleM: 0.001 }).scale).toBeCloseTo(0.1);
    // calGlobal queda true aunque la config traiga false o null.
    expect(prepararUpdatePlan({ ...config, calGlobal: null }).calGlobal).toBe(true);
  });
});

describe('prepararStamp', () => {
  it('pone 0 en cada número que falte y conserva el resto', () => {
    const config: CalibrationData & { planId: number } = {
      planId: 7,
      origen: { x_px: 10, y_px: 20 },
      scaleM: null,
      factorX: null,
      factorY: null,
      calGlobal: true,
    };
    expect(prepararStamp(config)).toEqual({
      planId: 7,
      origen: { x_px: 10, y_px: 20 },
      scaleM: 0,
      factorX: 0,
      factorY: 0,
      definedScale: 0,
    });
  });

  it('con todos los números los conserva tal cual', () => {
    const config: CalibrationData & { planId: number } = {
      planId: 7,
      origen: null,
      scaleM: 0.5,
      factorX: 0.51,
      factorY: 0.49,
      calGlobal: null,
      definedScale: 0.5,
    };
    expect(prepararStamp(config)).toEqual({
      planId: 7,
      origen: null,
      scaleM: 0.5,
      factorX: 0.51,
      factorY: 0.49,
      definedScale: 0.5,
    });
  });
});
