import { useEffect, useRef, type DependencyList } from 'react';

/** Corre `cb` con debounce (retraso tras la última tecla) tras cada cambio de `deps`: el
 *  cleanup cancela el timer pendiente, así que salir de pantalla dentro de la ventana
 *  PERDÍA la edición (H-3). Con `flushOnUnmount` el último `cb` pendiente se ejecuta
 *  también al desmontar (guardado al salir) y el `cb` debe leer su proyecto/estado
 *  capturados (refs), no el activo de la pestaña ya cambiado. Ej: RCIDesign guarda
 *  RCI (Red Contra Incendio) al salir aunque cambie de pestaña antes de los 600 ms. */
export function useDebouncedEffect(
  cb: () => void,
  delay: number,
  deps: DependencyList,
  opts?: { flushOnUnmount?: boolean },
) {
  const cbRef = useRef(cb);
  useEffect(() => {
    cbRef.current = cb;
  });
  const pendienteRef = useRef(false);
  useEffect(() => {
    pendienteRef.current = true;
    const timer = setTimeout(() => {
      pendienteRef.current = false;
      cbRef.current();
    }, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, delay]);
  useEffect(() => {
    return () => {
      if (opts?.flushOnUnmount && pendienteRef.current) {
        pendienteRef.current = false;
        cbRef.current();
      }
    };
    // Solo al desmontar: deps vacías a propósito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
