/** Informe RCI (Red Contra Incendio): re-extrae la geometría gris del dibujo de HOY y le
 *  mezcla solo los overrides amarillos guardados en BD (base de datos) — el blob nunca
 *  aporta geometría. Ej: plano editado sin visitar la pestaña → memoria con el dibujo de hoy. */
import { useEffect, useMemo, useState } from 'react';
import { getActiveProyectoId, loadFromStorage } from '../../services/storageService.ts';
import { loadRciDatos } from '../../services/projectDataService.ts';
import { TRAZOS_PREFIX } from '../../constants/storage-keys.ts';
import { pisoLbl } from '../../constants/index.ts';
import { usePlans } from '../../context/PlansContext.tsx';
import { useProject } from '../../context/ProjectContext.tsx';
import { extraerGris, mezclarOverrides } from '../../utils/rci/extract.ts';
import type { PisoRciFuente } from '../../utils/rci/extract.ts';
import { TECHO_DEF } from '../../utils/rci/ExtractNetwork.ts';
import { num } from '../../lib/rci/index.ts';
import { sembrarRci } from '../../utils/rci/RCIRowsModel.ts';
import { construirInformeRci, type RciInforme } from '../../utils/rci/RCIReport.ts';
import type { RciState } from '../../lib/rci/index.ts';
import type { DrawingData } from '../../utils/drawingSyncTypes.ts';
import type { Piso } from '../../lib/shared/projectTypes.ts';

/** Estado RCI + informe calculado; null = red inactiva, sin datos guardados o no calculable. */
export function useRciInforme(hasRci: boolean) {
  const { plans } = usePlans();
  const { pisos, proy } = useProject();
  const id = hasRci ? getActiveProyectoId() : null;
  const [ultima, setLectura] = useState<{
    id: string;
    datos: RciState | null;
    error: boolean;
  } | null>(null);

  if (ultima && ultima.id !== id) setLectura(null);
  const lectura = ultima?.id === id ? ultima : null;
  /** Fuentes por plano confirmado (misma construcción de RciDesign: label/NPT del piso del
   *  proyecto + doc de trazos del storage) — una sola verdad para extraer, sin duplicar. */
  const fuentes = useMemo<PisoRciFuente[]>(() => {
    const pisoPorNivel = new Map<string, Piso>();
    for (const p of pisos) pisoPorNivel.set(String(p.n), p);
    const out: PisoRciFuente[] = [];
    for (const plano of plans) {
      if (!plano || plano.status !== 'confirmed') continue;
      const piso = pisoPorNivel.get(String(plano.nivel));
      const doc = loadFromStorage<DrawingData | null>(TRAZOS_PREFIX + plano.id, null);
      out.push({
        planId: String(plano.id),
        label: piso ? pisoLbl(piso.n) : plano.name,
        npt: Number(piso?.npt) || 0,
        doc,
      });
    }
    return out;
  }, [plans, pisos]);

  useEffect(() => {
    if (!id) return;
    let activa = true;
    void loadRciDatos(id, { estricta: true }).then(
      (datos) => {
        if (activa) setLectura({ id, datos, error: false });
      },
      () => {
        if (activa) setLectura({ id, datos: null, error: true });
      },
    );
    return () => {
      activa = false;
    };
  }, [id]);

  const prev = lectura?.id === id ? lectura?.datos : null;
  const informe = useMemo<RciInforme | null>(() => {
    if (!lectura || lectura.id !== id || lectura.error) return null;
    const gris = extraerGris(fuentes, {
      techo: num(prev?.clas?.htecho) || TECHO_DEF,
      catalogoEsp: prev?.esp,
    });
    return construirInformeRci(sembrarRci(mezclarOverrides(gris, prev).estado, proy.nombre));
  }, [fuentes, prev, proy.nombre, id, lectura]);
  const aviso = !hasRci
    ? null
    : !id
      ? 'Sin proyecto activo'
      : lectura?.id !== id
        ? 'Cargando diseño'
        : lectura.error
          ? 'Error de lectura. Reabra el informe.'
          : prev && !informe
            ? 'No se pudo calcular el diseño'
            : null;
  return { informe, aviso };
}
