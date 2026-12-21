// Gate de "PDF listo" del visor de planos: store a nivel de módulo consumido con
// useSyncExternalStore (evita refs en render y setState en efectos) + overlay de carga
// ÚNICA por sesión. Extraído de ViewerPage (ronda A10) sin cambio de comportamiento.
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

// Arranca en `false` para que el overlay de carga pinte en el primer render cuando ya
// hay planos cacheados; si arrancara en `true`, el primer render muestra el visor vacío
// (getSnapshot cae al check 3) y solo tras el useEffect que resetea `ready=false` aparece
// el overlay — flash "visor vacío → carga → planos".
const pdfReadyStore = {
  ready: false,
  // El overlay de carga solo corresponde a la PRIMERA carga de la sesión — los cambios de
  // piso re-renderizan en vivo (trazos prefetchados), sin tapar el visor de nuevo. El cambio
  // de proyecto también lo tapa (isDrawingLoading), con el texto que nombra el visor: "Cargando
  // planos y redes…" — el mismo que pone el fallback de la ruta y el preload de index.html.
  everReady: false,
  listeners: new Set<() => void>(),
};
const avisar = (): void => pdfReadyStore.listeners.forEach((l) => l());

/** Estado del overlay de carga del visor: `pdfPendiente` (true = tapar el visor) y
 *  `handlePdfReady` (el onReady del raster del PDF). Ej: primer render con planos
 *  cacheados → pdfPendiente true hasta que el raster termina. */
export function usePdfReadyGate({
  plansLength,
  restoreDone,
  cloudRestoreDone,
  hasFilesReady,
  activeIndex,
  proyectoActivo,
}: {
  plansLength: number;
  restoreDone: boolean;
  cloudRestoreDone: boolean;
  hasFilesReady: boolean;
  activeIndex: number;
  proyectoActivo: string | null;
}): { pdfPendiente: boolean; handlePdfReady: () => void } {
  const pdfPendiente = useSyncExternalStore(
    (cb) => {
      pdfReadyStore.listeners.add(cb);
      return () => pdfReadyStore.listeners.delete(cb);
    },
    () => {
      const ready = pdfReadyStore.ready;
      // Sin planos todavía: overlay hasta que la restauración (local + nube) confirme vacío real.
      if (plansLength === 0) {
        return !(restoreDone && cloudRestoreDone);
      }
      // Con planos pero archivos aún no listos → carga.
      if (!hasFilesReady) return true;
      // Primera sesión sin render aún → carga. Cambios de piso posteriores: render en vivo
      // SIN overlay (everReady) — el spinner no vuelve a tapar el visor.
      if (!ready && !pdfReadyStore.everReady) return true;
      // Planos listos y PDF renderizado → visor.
      return false;
    },
  );
  const handlePdfReady = useCallback(() => {
    if (!pdfReadyStore.ready || !pdfReadyStore.everReady) {
      pdfReadyStore.ready = true;
      pdfReadyStore.everReady = true;
      avisar();
    }
  }, []);
  // Al cambiar de plano/archivo se vuelve a mostrar hasta el siguiente onReady.
  useEffect(() => {
    if (plansLength > 0 && hasFilesReady) {
      pdfReadyStore.ready = false;
      avisar();
    }
  }, [activeIndex, plansLength, hasFilesReady]);
  // Cambio de proyecto (misma sesión, login distinto o deep-link): everReady es de SESIÓN
  // y taparía el overlay de la carga real del proyecto nuevo — se resetea con el id activo.
  const proyectoPrevio = useRef(proyectoActivo);
  useEffect(() => {
    if (proyectoPrevio.current !== proyectoActivo) {
      proyectoPrevio.current = proyectoActivo;
      pdfReadyStore.everReady = false;
      pdfReadyStore.ready = false;
      avisar();
    }
  }, [proyectoActivo]);
  // Fallback: si onReady nunca llega, no bloquear para siempre.
  useEffect(() => {
    if (plansLength > 0 && hasFilesReady) {
      const t = setTimeout(() => {
        pdfReadyStore.ready = true;
        avisar();
      }, 10000);
      return () => clearTimeout(t);
    }
  }, [plansLength, hasFilesReady]);
  return { pdfPendiente, handlePdfReady };
}
