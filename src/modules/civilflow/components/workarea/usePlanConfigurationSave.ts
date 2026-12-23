/** Validación y guardado de la configuración del plano: exige nivel, origen y escala,
 *  bloquea diferencias X/Y > 5 % y pide confirmación en la primera calibración del proyecto.
 *  Ej: factorX 0.55 y factorY 0.5 con scaleM 0.5 -> 10 % de diferencia -> toast de error y no guarda. */
import { useEffect, useRef, useState } from 'react';

/** Payload que se entrega a onSaveConfig al confirmar el guardado (scaleM en m/px). */
export interface PlanConfigurationPayload {
  planId: number;
  origen: { x_px: number; y_px: number } | null;
  scaleM: number | null;
  factorX: number | null;
  factorY: number | null;
  calGlobal: boolean | null;
  definedScale: number | null;
}

/** Parámetros del guardado: valores de calibración vigentes y callbacks del modal. */
export interface UsePlanConfigurationSaveParams {
  planId: number;
  planNivel: number | null;
  origen: { x_px: number; y_px: number } | null;
  scaleM: number | null;
  preScaleM: number | null;
  factorX: number | null;
  factorY: number | null;
  definedScale: number | null;
  /** True cuando NINGÚN plan del proyecto tiene origen + scaleM guardados: se pide confirmación extra. */
  esPrimeraCalibracion: boolean;
  showToast: (msg: string, type?: 'err' | 'ok' | 'warn') => void;
  onSaveConfig: (config: PlanConfigurationPayload) => void;
  /** Marca el formulario como guardado: el padre vuelve a hasSaved = true. */
  onMarkSaved: () => void;
}

/** Valida y guarda la calibración del plano.
 *  Ej: plano con nivel 2, origen y scaleM 0.01 -> onSaveConfig con calGlobal=true y toast "Configuración guardada". */
export function usePlanConfigurationSave({
  planId,
  planNivel,
  origen,
  scaleM,
  preScaleM,
  factorX,
  factorY,
  definedScale,
  esPrimeraCalibracion,
  showToast,
  onSaveConfig,
  onMarkSaved,
}: UsePlanConfigurationSaveParams) {
  const [saved, setSaved] = useState(false);
  const [confirmFirstCal, setConfirmFirstCal] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    },
    [],
  );

  /** Puerta del guardado: exige nivel asignado, origen marcado y al menos un eje calibrado, y bloquea si |factorX−factorY|/scaleM (escala metros por pixel) supera 5 % (posible distorsión);
   * si es la primera calibración del proyecto pide confirmación antes de ejecutarGuardado. */
  const guardarConfig = () => {
    if (planNivel === null || planNivel === undefined) {
      showToast('Asigne un nivel antes de guardar (Paso 1)', 'err');
      return;
    }
    if (!origen) {
      showToast('Defina el origen antes de guardar (Paso 2)', 'err');
      return;
    }
    if (!scaleM && !preScaleM) {
      showToast('Calibre al menos un eje antes de guardar', 'err');
      return;
    }
    // El control de "Alcance" se eliminó del modal: toda calibración se guarda con
    // calGlobal=true (ver comentario en handleSaveConfig de PlanosTab).

    // Bloquea guardar si la diferencia de calibración X/Y supera el 5%
    const diffPctVal =
      factorX && factorY && scaleM ? (Math.abs(factorX - factorY) / scaleM) * 100 : 0;
    if (diffPctVal > 5) {
      showToast(
        `No se puede guardar: La diferencia de calibración X/Y (${diffPctVal.toFixed(1)}%) supera el 5%.`,
        'err',
      );
      return;
    }

    // Aviso de primera calibración: si NINGÚN plan del proyecto tiene origen + scaleM guardados
    // aún, esta será la calibración base del proyecto. El alcance ya no se pregunta, así que se
    // muestra un modal de confirmación antes de guardar: el usuario acepta (y se guarda) o
    // cancela (y no se guarda nada). El botón "Usar calibración previa" en PlanosTab propaga
    // esta escala a planes nuevos automáticamente.
    if (esPrimeraCalibracion) {
      setConfirmFirstCal(true);
      return;
    }

    ejecutarGuardado();
  };

  /** Ejecuta la persistencia ya validada: llama a onSaveConfig, muestra el toast ok y marca
   *  "guardado" durante 2.5 s. Ej: guardar en el plano 7 -> onSaveConfig recibe planId 7. */
  const ejecutarGuardado = () => {
    onSaveConfig({
      planId,
      origen,
      scaleM: scaleM || preScaleM,
      factorX,
      factorY,
      // Alcance ya no se pregunta al usuario: toda calibración aplica a todos los planos del
      // proyecto. Mantener el campo calGlobal=true para no romper `globalCal` / `Usar calibración
      // previa` en PlanosTab (PlanosTab.tsx:289-298), que filtra por calGlobal===true.
      calGlobal: true,
      definedScale,
    });

    showToast('Configuración guardada', 'ok');
    setSaved(true);
    onMarkSaved();
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => {
      setSaved(false);
      savedTimerRef.current = null;
    }, 2500);
  };

  return {
    saved,
    confirmFirstCal,
    setConfirmFirstCal,
    guardarConfig,
    ejecutarGuardado,
  };
}
