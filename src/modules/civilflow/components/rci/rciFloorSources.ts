/** Fuentes por piso de la red contra incendio (RCI): los planos confirmados cuyo trazo alimenta
 *  el cálculo, reutilizando lo ya leído mientras su firma no cambie. Ej: dos guardados (planos 3
 *  y 7) → se re-leen 3 y 7; el resto sale de la caché de módulo. */
import { useMemo } from 'react';
import { leerDocDePlan } from '../../utils/readPlanDrawing.ts';
import { getActiveProyectoId } from '../../services/storageService.ts';
import type { Piso } from '../../lib/shared/projectTypes.ts';
import type { DrawingData } from '../../utils/drawingSyncTypes.ts';
import type { PisoRciFuente } from '../../utils/rci/extract.ts';
import {
  nuevoAcumulador,
  seleccionarFuentes,
  type EntradaFuenteRci,
  type PlanoRciEntrada,
} from '../../utils/rci/fuentesRci.ts';

/** Índice por plano (ronda 4B): la fuente ya leída se reutiliza mientras su firma no cambie,
 *  así un EV_TRAZOS_SAVED de UN plano no re-lee el trazo de todos. La firma lleva proyecto,
 *  piso y nombre: cambia cualquiera de ellos y la entrada se re-lee (nunca queda rancio). */
const cacheFuentes = new Map<string, EntradaFuenteRci>();
/** Eventos EV_TRAZOS_SAVED agrupados entre renders (ver fuentesRci.ts): qué planos re-leer —
 *  acumula VARIOS eventos (la marca escalar anterior pisaba a los anteriores del grupo). */
export const acumuladorTrazosFuentes = nuevoAcumulador();

/** Fuentes por plano confirmado: label y NPT (Nivel de Piso Terminado) del piso + doc de trazos
 *  RCI (Red Contra Incendio); la acumulación/selección/poda vive en fuentesRci.ts. Ej: dos
 *  guardados (planos 3 y 7) → se re-leen 3 y 7; el resto sale de caché si su firma no cambió.
 *  El caché y el acumulador son de MÓDULO a propósito: un ref leído en render lo veta el linter
 *  (react-hooks/refs) y sobreviven a re-montajes sin quedar rancios porque la firma incluye
 *  proyecto, piso y nombre. Un EV_TRAZOS_SAVED de UN plano re-lee SOLO ese plano. */
export function useRciFloorSources(
  planes: readonly PlanoRciEntrada[],
  pisos: readonly Piso[],
  trazosTick: number,
): PisoRciFuente[] {
  const fuentes = useMemo<PisoRciFuente[]>(() => {
    const proyecto = String(getActiveProyectoId() ?? '');
    return seleccionarFuentes(
      acumuladorTrazosFuentes,
      planes,
      pisos,
      cacheFuentes,
      (planId) => leerDocDePlan<DrawingData>(planId),
      proyecto,
    );
    // trazosTick es la dependencia viva (EV_TRAZOS_SAVED del autosave del visor) — sin él,
    // los ramales/muros/rociadores dibujados DESPUÉS de montar RCI no llegaban a
    // «Ramales del piso» ni a las verificaciones (doc rancio, orig. usuario).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planes, pisos, trazosTick]);
  return fuentes;
}
