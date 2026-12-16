/** Opciones de red del visor: grosor de líneas (preferencia por plano), redes visibles en
 *  la barra, redes ocultas/bloqueadas (preferencia de dispositivo) y reset del padre
 *  tributario al cambiar de red o tipo de tramo. Compone useActiveNetsVisibility y
 *  useNetVisibilityState sin cambiar su orden relativo de efectos.
 *  Ej: al soltar el deslizador de grosor en 2.0×, el motor marca dirty una sola vez y el
 *  factor persiste con el plano al guardar. */
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import { useActiveNetsVisibility } from './useActiveNetsVisibility.ts';
import { useNetVisibilityState } from './useNetVisibilityState.ts';

interface UseViewerNetworkOptionsParams {
  engineRef: MutableRefObject<PlanoEngine | null>;
  engineReady: boolean;
  activeNetworks: Set<string>;
  activeNet: string;
  setActiveNet: Dispatch<SetStateAction<string>>;
  tipoTramo: string;
}

export function useViewerNetworkOptions({
  engineRef,
  engineReady,
  activeNetworks,
  activeNet,
  setActiveNet,
  tipoTramo,
}: UseViewerNetworkOptionsParams) {
  // Grosor de líneas (slider bajo la barra de redes): factor multiplicador de todos los
  // lineWidth del dibujo, persistido por plano (cf_planos.line_width vía serializeWork).
  const [lineWidthScale, setLineWidthScale] = useState(1);

  useEffect(() => {
    const v = engineRef.current?.lineWidthScale;
    if (v && v > 0) setLineWidthScale(v);
  }, [engineReady, engineRef]);

  const { finalVisibleNets, recolectoraActive, rejillasActive } =
    useActiveNetsVisibility(activeNetworks);

  // Redes ocultas/bloqueadas: estado + persistencia + toggles + restore + prune viven en
  // pdfViewer/useNetVisibilityState (preferencia de dispositivo, no datos del proyecto).
  const { hiddenNets, lockedNets, handleToggleHidden, handleToggleLocked, handleSelectNet } =
    useNetVisibilityState({
      engineRef,
      engineReady,
      finalVisibleNets,
      activeNet,
      setActiveNet,
    });

  const prevResetKey = useRef('');
  const resetKey = activeNet + '|' + tipoTramo;
  useEffect(() => {
    if (resetKey === prevResetKey.current) return;
    prevResetKey.current = resetKey;
    if (engineRef.current) engineRef.current.setPadreTributario(null);
  }, [resetKey, engineRef]);

  return {
    lineWidthScale,
    setLineWidthScale,
    finalVisibleNets,
    recolectoraActive,
    rejillasActive,
    hiddenNets,
    lockedNets,
    handleToggleHidden,
    handleToggleLocked,
    handleSelectNet,
  };
}
