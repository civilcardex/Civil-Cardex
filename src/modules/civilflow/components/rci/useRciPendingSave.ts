// Borrador RCI (Red Contra Incendio) pendiente de confirmacion: registro en
// sessionStorage por cuenta+proyecto, guardado con confirmacion del servidor y
// descarte expl?cito. Extraido de RCIDesign (etapa 5) sin cambio de comportamiento:
// la recuperaci?n al montar sigue viviendo en el Editor, que usa pendienteRef/setAviso.
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { encolarSaveRci } from '../../services/rciSaveQueue.ts';
import type { RciState } from '../../lib/rci/types.ts';

export interface RciPendienteGuardado {
  /** Copia pendiente vigente (la recuperaci?n al montar la siembra si hay borrador). */
  pendienteRef: MutableRefObject<{
    proyectoId: string;
    est: RciState;
    clave: string;
    id: string;
  } | null>;
  aviso: string;
  setAviso: (v: string) => void;
  registrar: (est: RciState) => void;
  guardar: () => void;
  descartar: () => void;
}

/** Hook del borrador pendiente: registrar en cada edicion, guardar (debounce del Editor
 *  + evento online) confirmando con el servidor, descartar a petici?n con confirmaci?n. */
export function useRciPendienteGuardado(recargar: () => void): RciPendienteGuardado {
  const [aviso, setAviso] = useState('');
  const pendienteRef = useRef<{
    proyectoId: string;
    est: RciState;
    clave: string;
    id: string;
  } | null>(null);
  const enviando = useRef(new WeakSet<RciState>());
  const registrar = useCallback((est: RciState) => {
    const rev = est.revisionLocal;
    if (!rev) return;
    const clave = 'rci_pendiente:' + rev.cuenta + ':' + rev.proyecto;
    const pendiente = { clave, proyectoId: rev.proyecto, est, id: crypto.randomUUID() };
    pendienteRef.current = pendiente;
    try {
      sessionStorage.setItem(clave, JSON.stringify(pendiente));
    } catch {
      setAviso('No se pudo conservar el borrador local.');
    }
  }, []);
  const guardar = useCallback(() => {
    const pendiente = pendienteRef.current;
    if (!pendiente || enviando.current.has(pendiente.est)) return;
    const { est, proyectoId, clave, id } = pendiente;
    enviando.current.add(est);
    void encolarSaveRci(proyectoId, est).then((ok) => {
      enviando.current.delete(est);
      if (ok) {
        try {
          const copia = JSON.parse(sessionStorage.getItem(clave) || 'null');
          if (copia?.id === id) sessionStorage.removeItem(clave);
          else if (
            copia?.id === pendienteRef.current?.id &&
            copia &&
            copia.est.revisionLocal?.sesion === est.revisionLocal?.sesion
          )
            sessionStorage.setItem(clave, JSON.stringify(pendienteRef.current));
        } catch {
          setAviso('Revise la copia local.');
        }
      }
      if (pendienteRef.current !== pendiente) return;
      if (ok) {
        pendienteRef.current = null;
        setAviso('');
      } else
        setAviso(
          'Guardado sin confirmar. Si otra sesión cambió el diseño, conserve el borrador y revise la versión remota.',
        );
    });
  }, []);
  function descartar() {
    const pendiente = pendienteRef.current;
    if (!pendiente) return;
    if (enviando.current.has(pendiente.est)) {
      setAviso('Espere la confirmación del guardado antes de descartar.');
      return;
    }
    if (
      !window.confirm(
        '¿Descartar los cambios locales y cargar el diseño del servidor? Descargue el borrador antes si desea conservarlo.',
      )
    )
      return;
    try {
      const copia = JSON.parse(sessionStorage.getItem(pendiente.clave) || 'null');
      if (copia && copia.id !== pendiente.id) {
        setAviso('La copia local cambió. Revísela antes de continuar.');
        return;
      }
      sessionStorage.removeItem(pendiente.clave);
      pendienteRef.current = null;
      recargar();
    } catch {
      setAviso('No se pudo descartar la copia local.');
    }
  }
  useEffect(() => {
    window.addEventListener('online', guardar);
    return () => window.removeEventListener('online', guardar);
  }, [guardar]);
  return { pendienteRef, aviso, setAviso, registrar, guardar, descartar };
}
