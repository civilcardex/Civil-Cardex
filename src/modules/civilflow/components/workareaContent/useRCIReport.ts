/** Informe RCI (Red Contra Incendio): re-extrae la geometría gris del dibujo de HOY y le
 *  mezcla solo los overrides amarillos guardados en BD (base de datos) — el blob nunca
 *  aporta geometría. Ej: plano editado sin visitar la pestaña → memoria con el dibujo de hoy. */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../../lib/supabase';
import { getActiveProyectoId, loadFromStorage } from '../../services/storageService.ts';
import { loadRciDatos, saveRciDatos } from '../../services/projectDataService.ts';
import { TRAZOS_PREFIX } from '../../constants/storage-keys.ts';
import { usePlans } from '../../context/PlansContext.tsx';
import { useProject } from '../../context/ProjectContext.tsx';
import { extraerGris, mezclarOverrides } from '../../utils/rci/extract.ts';
import type { PisoRciFuente } from '../../utils/rci/extract.ts';
import { TECHO_DEF } from '../../utils/rci/ExtractNetwork.ts';
import { num } from '../../lib/rci/index.ts';
import { sembrarRci } from '../../utils/rci/RCIRowsModel.ts';
import { construirInformeRci, type RciInforme } from '../../utils/rci/RCIReport.ts';
import { dibujosDeFuentes } from '../../utils/rci/dibujoPiso.ts';
import { requiereSismo } from '../../constants/rciCountryStandards.ts';
import {
  nuevoAcumulador,
  seleccionarFuentes,
  type EntradaFuenteRci,
} from '../../utils/rci/fuentesRci.ts';
import type { RciState } from '../../lib/rci/index.ts';
import type { DrawingData } from '../../utils/drawingSyncTypes.ts';

/** ¿Hay un borrador RCI (Red Contra Incendio) pendiente de confirmación de ESTA cuenta en esta
 *  pestaña? La clave es `rci_pendiente:<cuenta>:<proyecto>` (sessionStorage, escrita por el
 *  diseño en cada edición; se borra al confirmar el guardado): el borrador de otra cuenta en la
 *  misma pestaña no es trabajo de esta sesión y no debe bloquear su informe. Mientras la cuenta
 *  aún no se conoce se mantiene el chequeo conservador por proyecto.
 *  Ej: cuenta u2 con borrador de u1 en p1 → false. */
function borradorRciPendiente(cuenta: string | null, proyectoId: string | null): boolean {
  if (!proyectoId) return false;
  try {
    if (cuenta) return sessionStorage.getItem(`rci_pendiente:${cuenta}:${proyectoId}`) !== null;
    for (let i = 0; i < sessionStorage.length; i++) {
      const partes = (sessionStorage.key(i) ?? '').split(':');
      if (partes[0] === 'rci_pendiente' && partes[2] === proyectoId) return true;
    }
  } catch {
    // sessionStorage no disponible: sin señal de borrador (la lectura de la BD manda).
  }
  return false;
}

/** Estado RCI + informe calculado; null = red inactiva, sin datos guardados o no calculable. */
export function useRciInforme(hasRci: boolean) {
  const { plans } = usePlans();
  const { pisos, proy } = useProject();
  const id = hasRci ? getActiveProyectoId() : null;
  // Cuenta de la sesión para aislar el borrador pendiente (la clave lo incluye): null mientras
  // no se conoce, y entonces el chequeo conservador por proyecto sigue vigente.
  const [cuenta, setCuenta] = useState<string | null>(null);
  useEffect(() => {
    let activa = true;
    void supabase.auth.getSession().then(
      ({ data }) => {
        if (activa) setCuenta(data.session?.user?.id ?? null);
      },
      () => {
        /* sin sesión legible: se conserva el chequeo conservador */
      },
    );
    return () => {
      activa = false;
    };
  }, []);
  const [ultima, setLectura] = useState<{
    id: string;
    datos: RciState | null;
    error: boolean;
    /** Versión de fila leída (para guardar sin pisar a otro editor). */
    version: string;
  } | null>(null);

  if (ultima && ultima.id !== id) setLectura(null);
  const lectura = ultima?.id === id ? ultima : null;
  /** Fuentes por plano confirmado (misma construcción de RciDesign vía fuentesRci.ts:
   *  label/NPT del piso + doc de trazos del storage) — una sola verdad para extraer, sin duplicar. */
  const fuentes = useMemo<PisoRciFuente[]>(
    () =>
      seleccionarFuentes(
        nuevoAcumulador(),
        plans,
        pisos,
        new Map<string, EntradaFuenteRci>(),
        (planId) => loadFromStorage<DrawingData | null>(TRAZOS_PREFIX + String(planId), null),
        String(id ?? ''),
      ),
    [plans, pisos, id],
  );

  useEffect(() => {
    if (!id) return;
    let activa = true;
    let version = '';
    void loadRciDatos(id, {
      estricta: true,
      version: (v) => {
        version = v;
      },
    }).then(
      (datos) => {
        if (activa) setLectura({ id, datos, error: false, version });
      },
      () => {
        if (activa) setLectura({ id, datos: null, error: true, version: '' });
      },
    );
    return () => {
      activa = false;
    };
  }, [id]);

  const prev = lectura?.id === id ? lectura?.datos : null;
  /* Cambio de una clave del bloque de informe (selección de capítulos, matrícula, revisiones):
   * se guarda por el MISMO canal que el diseño (saveRciDatos) llevando la versión de fila
   * leída en revisionLocal, y se actualiza la lectura para que el siguiente guardado parta de
   * la versión nueva (saveRciDatos actualiza revisionLocal.ts con la del servidor).
   * Devuelve false si no se pudo (sin sesión, solo lectura o sin diseño guardado). */
  const guardarInf = async (patch: Partial<RciState['inf']>): Promise<boolean> => {
    if (!id || !cuenta || !lectura?.datos) return false;
    /* secs se MEZCLA por clave (otros módulos pueden tener la suya); el resto reemplaza. */
    const infNuevo = { ...lectura.datos.inf, ...patch };
    if (patch.secs) infNuevo.secs = { ...lectura.datos.inf.secs, ...patch.secs };
    const revision = { ts: lectura.version, cuenta, proyecto: id, sesion: crypto.randomUUID() };
    const nuevo: RciState = { ...lectura.datos, inf: infNuevo, revisionLocal: revision };
    const ok = await saveRciDatos(id, nuevo);
    if (ok) setLectura({ id, datos: nuevo, error: false, version: revision.ts });
    return ok;
  };
  const informe = useMemo<RciInforme | null>(() => {
    if (!lectura || lectura.id !== id || lectura.error) return null;
    const gris = extraerGris(fuentes, {
      techo: num(prev?.clas?.htecho) || TECHO_DEF,
      catalogoEsp: prev?.esp,
    });
    const est = sembrarRci(mezclarOverrides(gris, prev).estado, proy.nombre);
    /* La memoria evalúa la MISMA geometría que el diseño (todos los pisos confirmados): un
     * soporte fuera de límite o una riostra de montante no puede desaparecer al informar. */
    const dibujos = dibujosDeFuentes(fuentes, requiereSismo(est), est.local.losaRestr === 'Sí');
    return construirInformeRci(est, plans, dibujos);
    // La lectura cambia de identidad al guardar la selección/matrícula/revisiones.
  }, [fuentes, prev, proy.nombre, id, lectura, plans]);
  const aviso = !hasRci
    ? null
    : !id
      ? 'Sin proyecto activo'
      : lectura?.id !== id
        ? 'Cargando diseño'
        : lectura.error
          ? 'Error de lectura. Reabra el informe.'
          : // H-03: el informe lee la BD; si el diseño tiene un borrador sin confirmar, la
            // memoria podría no corresponder a lo editado → se bloquea la descarga.
            borradorRciPendiente(cuenta, id)
            ? 'Cambios RCI sin guardar: confirme el guardado antes de descargar la memoria.'
            : prev && !informe
              ? 'No se pudo calcular el diseño'
              : null;
  return { informe, aviso, guardarInf };
}
