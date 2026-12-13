import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { getActiveProyectoId } from '../services/storageService.ts';
import { devError } from '../../../utils/devError.ts';
import { unirOverrides, claveBajante, claveCanal } from '../utils/rainwaterOverrideStore.ts';
import { loadRainwaterOverrides, saveRainwaterOverrides } from './rainwaterOverridesService.ts';
import type { BajanteLL, CanalLL } from './rainwaterTypes.ts';

/** Restaura tus ediciones manuales de lluvia (ll (Lluvias)) desde la BD (base de datos) al abrir otra obra y las
 * vuelve a guardar; así lo que editaste a mano sobrevive al reload. Ej: abres otra obra → los bajantes y canales
 * que habías ajustado reaparecen tal cual. */
export function useRainwaterRestore(params: {
  bajantesLl: BajanteLL[];
  canalesLl: CanalLL[];
  setBajantesLl: Dispatch<SetStateAction<BajanteLL[]>>;
  setCanalesLl: Dispatch<SetStateAction<CanalLL[]>>;
  tumbasRef: { current: string[] };
}): void {
  const { bajantesLl, canalesLl, setBajantesLl, setCanalesLl, tumbasRef } = params;

  // Persistencia de overrides manuales (gap 5): se restauran desde la BD al montar y se
  // sincronizan debounced (600 ms). Lo autocalculado sigue derivándose del dibujo; estas
  // tablas solo guardan lo que el usuario editó a mano.
  const saveTimerRef = useRef<number | null>(null);
  useEffect(() => {
    const proyectoId = getActiveProyectoId();
    if (!proyectoId) return;
    let cancelled = false;
    void loadRainwaterOverrides(proyectoId)
      .then((overrides) => {
        if (cancelled) return;
        // Unión (local manda): una carga de BD anterior al último flush no pisa ediciones
        // recién hechas en otra instancia del provider (visor→tablas).
        setBajantesLl((prev) =>
          unirOverrides(prev, claveBajante, overrides.bajantes, tumbasRef.current),
        );
        setCanalesLl((prev) =>
          unirOverrides(prev, claveCanal, overrides.canales, tumbasRef.current),
        );
      })
      .catch((e) => devError('RainwaterContext load overrides:', e));
    return () => {
      cancelled = true;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    };
  }, [setBajantesLl, setCanalesLl, tumbasRef]);

  // Snapshot fresco + bandera para el flush de desmonte (los closures nacen viejos).
  const pendientesRef = useRef({ bajantesLl, canalesLl });
  const sucioRef = useRef(false);
  useEffect(() => {
    pendientesRef.current = { bajantesLl, canalesLl };
  }, [bajantesLl, canalesLl]);
  // Sincroniza overrides manuales a BD con debounce 600 ms; el flush de desmonte de abajo cubre lo que quede sucio al cambiar de visor a tablas.
  useEffect(() => {
    const proyectoId = getActiveProyectoId();
    if (!proyectoId) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    sucioRef.current = true;
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      sucioRef.current = false;
      void saveRainwaterOverrides(proyectoId, bajantesLl, canalesLl).catch((e) =>
        devError('RainwaterContext save overrides:', e),
      );
    }, 600);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    };
  }, [bajantesLl, canalesLl]);
  // Flush SOLO al desmontar (cambio visor→tablas): antes el timer se cancelaba y la edición
  // del dibujo nunca llegaba a BD — la tabla (provider nuevo, lee BD) no la mostraba.
  // Efecto con [] para no disparar en cada edición (mataría el debounce).

  useEffect(
    () => () => {
      if (!sucioRef.current) return;
      sucioRef.current = false;
      const proyectoId = getActiveProyectoId();
      if (!proyectoId) return;
      const p = pendientesRef.current;
      void saveRainwaterOverrides(proyectoId, p.bajantesLl, p.canalesLl).catch((e) =>
        devError('RainwaterContext flush overrides:', e),
      );
    },
    [],
  );
}
