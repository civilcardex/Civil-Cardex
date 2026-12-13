/** Preparación de datos al asignar piso y al guardar la calibración: qué se siembra, qué va a la meta y qué se estampa en el doc.
 *  Ej: asignar piso con escala global siembra esa escala con origen null para marcar el propio. */
import type { CalibrationData, ConfigCalibracion, PlanCalibFuente } from './plansTabCalibration.ts';

/** Datos para decidir si un plano recién asignado necesita marcar su propio origen. */
export interface AsignacionPisoInput {
  planId: number;
  globalCal: CalibrationData | null;
  calData: Record<number, CalibrationData>;
  plans: PlanCalibFuente[];
}

/** Campos de la meta que se escriben al guardar la calibración de un plano. */
export interface UpdatePlanCalibracion {
  scale: number;
  origen: { x_px: number; y_px: number } | null;
  factorX: number | null;
  factorY: number | null;
  calGlobal: boolean;
  definedScale?: number | null;
}

/** Decide la siembra tras asignar piso: con escala global y sin origen propio, siembra la escala global con origen null (sembrado no cuenta como propio).
 *  Ej: globalCal presente y plano sin origen en meta ni en calData -> necesitaOrigen true y entrada sembrada, conservando la identificación de ese archivo. */
export function prepararAsignacionPiso(input: AsignacionPisoInput): {
  necesitaOrigen: boolean;
  calDataSembrada: CalibrationData | null;
} {
  const { planId, globalCal, calData, plans } = input;
  const necesitaOrigen =
    !!globalCal && !calData[planId]?.origen && !plans.find((p) => p.id === planId)?.origen;
  if (!necesitaOrigen) return { necesitaOrigen: false, calDataSembrada: null };
  return {
    necesitaOrigen: true,
    calDataSembrada: {
      origen: null,
      scaleM: globalCal!.scaleM,
      factorX: globalCal!.factorX,
      factorY: globalCal!.factorY,
      calGlobal: null,
      definedScale: globalCal!.definedScale,
    },
  };
}

/** Arma lo que va a la meta del plano: la etiqueta de escala es scaleM (escala metros por pixel) por 100 (o 100 si falta) y el alcance queda global siempre.
 *  Ej: scaleM 0.5 -> scale 50; sin scaleM -> scale 100 y calGlobal true. */
export function prepararUpdatePlan(
  config: CalibrationData & { planId: number },
): UpdatePlanCalibracion {
  return {
    // El meta conserva el factor exacto; se redondea solo el rótulo.
    scale: config.scaleM ? config.scaleM * 100 : 100,
    origen: config.origen,
    factorX: config.factorX,
    factorY: config.factorY,
    // Alcance ya no se pregunta en el configurador — toda calibración se guarda como
    // "global" para que la escala del proyecto siga propagándose a planes nuevos.
    calGlobal: true,
    definedScale: config.definedScale,
  };
}

/** Calibración lista para estampar sobre el doc de trazos, con 0 en cada número que falte.
 *  Ej: config sin factorY -> el stamp lleva factorY 0 y el resto igual. */
export function prepararStamp(config: CalibrationData & { planId: number }): ConfigCalibracion {
  return {
    planId: config.planId,
    origen: config.origen,
    scaleM: config.scaleM ?? 0,
    factorX: config.factorX ?? 0,
    factorY: config.factorY ?? 0,
    definedScale: config.definedScale ?? 0,
  };
}
