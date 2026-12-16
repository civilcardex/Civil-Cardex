/** Visibilidad de la isometría: qué redes y qué pisos se dibujan. Es solo sesión (visual), no se persiste.
 * Ej: proyecto con san (Sanitaria) activa -> la isometría apila sus bajantes de todos los pisos; pisosVisibles null = todos. */
import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { NETS } from '../../../lib/PlanoEngine/PlanoState.ts';
import { TRAZOS_PREFIX } from '../../../constants/storage-keys.ts';
import { loadFromStorage } from '../../../services/storageService.ts';

/** Entradas del hook: las redes activas del proyecto y los planos (solo se usa su id). */
export interface IsometryVisibilityInput {
  redes?: ReadonlySet<string> | null;
  plans?: readonly { id: number }[] | null;
}

/** Estado devuelto: redes/pisos visibles y sus conmutadores. */
export interface IsometryVisibility {
  activeNets: Set<string>;
  toggleNet: (netId: string) => void;
  sortedNets: string[];
  pisosVisibles: Set<number> | null;
  setPisosVisibles: Dispatch<SetStateAction<Set<number> | null>>;
}

/** Redes visibles = las REDES ACTIVAS del proyecto (las mismas de la barra de redes/InfoTab) — no todas las que tengan datos ni una preferencia global de navegador
 * (la clave ISO_ACTIVE_NETS_KEY era compartida entre proyectos y quedaba stale). Fallback: redes con datos en caché si el proyecto aún no definió redes activas.
 * Ej: redes {san, af (Agua Fria)} -> activeNets {san, af} y sortedNets [af, san]. */
export function useIsometryVisibility(input: IsometryVisibilityInput): IsometryVisibility {
  const { redes, plans } = input;
  const [activeNets, setActiveNets] = useState<Set<string>>(() => {
    if (redes && redes.size > 0) return new Set(redes);
    if (!plans) return new Set();
    const withData: string[] = [];
    for (const n of NETS) {
      for (const plan of plans) {
        // Hay que pasar por el accessor con prefijo civilflow_ con el que todo escribe
        // (storageService.ts) — un localStorage.getItem directo aquí no tenía ese prefijo y
        // siempre leía una clave que nadie escribe.
        const data = loadFromStorage<{
          ramales?: { net: string }[];
          bajantes?: { net: string }[];
        } | null>(TRAZOS_PREFIX + plan.id, null);
        if (data) {
          if (
            (data.ramales || []).some((r) => r.net === n.id) ||
            (data.bajantes || []).some((b) => b.net === n.id)
          ) {
            withData.push(n.id);
            break;
          }
        }
      }
    }
    return new Set(withData);
  });

  const toggleNet = useCallback((netId: string) => {
    setActiveNets((prev) => {
      const next = new Set(prev);
      if (next.has(netId)) next.delete(netId);
      else next.add(netId);
      return next;
    });
  }, []);

  const sortedNets = useMemo(() => [...activeNets].toSorted(), [activeNets]);

  // Pisos visibles (orig. usuario): null = todos. Con selección, el render dibuja SOLO los
  // pisos chequeados + las piezas con asociación entre pisos cuyo otro extremo sigue visible
  // (bajante con descarga/origen en un piso activo, fantasmas XFG (fantasma entrepisos)). Solo sesión (visual).
  // El popover de la toolbar maneja el toggle/Todos/Ninguno.
  const [pisosVisibles, setPisosVisibles] = useState<Set<number> | null>(null);

  return { activeNets, toggleNet, sortedNets, pisosVisibles, setPisosVisibles };
}
