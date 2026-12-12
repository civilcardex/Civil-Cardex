import { splitPtr } from './keys.ts';
import {
  loadData,
  ldesvioIdFor,
  buildLdesvioRamal,
  aFrameDe,
  type LocalGhostDrawingData,
} from './crossFloorStorage.ts';

/** Re-ancla anillos layout-2 (y el inicio del LD_ (ramal desvio entrepisos) asociado) al bajante superior actual tras recalibración en otro dispositivo, para que no queden corridos del ancla.
 * Ej: superior movido +10 píxeles en X → dx del anillo sube 10 (si supera 1e-9) y el LD_ arranca en el ancla nueva. */
export function reanclarAnillosLayout2(data: LocalGhostDrawingData, pid: string): boolean {
  let dirty = false;
  for (const b of data.bajantes ?? []) {
    // PREFERIR origenId (apunta ARRIBA = el ancla del anillo). descargaEnId apunta ABAJO: para
    // el anillo la fórmula dx = partner − portador sigue siendo correcta (anillo legacy sobre
    // el superior), pero el LD_<id> derivado de un down-pointer no existe — ese no se toca.
    const puntero = b.origenId || b.descargaEnId;
    if (!puntero || !puntero.includes('|')) continue;
    const [upperPlanId, upperId] = splitPtr(puntero, '');
    if (!upperPlanId || !upperId || upperPlanId === pid) continue;
    const upper = leerPlano(upperPlanId).bajantes?.find((x) => x.id === upperId);
    if (!upper || upper.x == null || upper.y == null) continue;
    const anchor = aFrameDe({ x: upper.x, y: upper.y }, upperPlanId, pid);
    let dirtyB = false;
    const desp = { ...(b.desplazamientos ?? {}) };
    for (const lvlKey of Object.keys(desp)) {
      if (desp[lvlKey]?.Ldesvio) {
        const nx = anchor.x - (b.x ?? 0);
        const ny = anchor.y - (b.y ?? 0);
        // Épsilon: sin esto el "cambio" idempotente marcaba dirty en CADA apertura →
        // saveData + RPC destructivo por piso asociado y por carga, sin cambiar nada.
        if (
          Math.abs((desp[lvlKey]?.dx ?? 0) - nx) > 1e-9 ||
          Math.abs((desp[lvlKey]?.dy ?? 0) - ny) > 1e-9
        ) {
          desp[lvlKey] = { ...desp[lvlKey], dx: nx, dy: ny };
          dirtyB = true;
        }
      }
    }
    if (dirtyB) {
      b.desplazamientos = desp;
      dirty = true;
    }
    // Inicio del Ldesvio = ancla del superior. RECONSTRUIR con buildLdesvioRamal (como hace
    // updateCrossFloorLdesvioStartPoint): tocar solo pts[0]/totalL dejaba la etiqueta
    // descolgada del segmento movido.
    const ldId = ldesvioIdFor(upperId);
    const ld = (data.ramales ?? []).find((r) => r.id === ldId);
    if (ld?.pts?.length) {
      const [x2, y2] = ld.pts[ld.pts.length - 1];
      if (Math.abs(ld.pts[0][0] - anchor.x) > 0.01 || Math.abs(ld.pts[0][1] - anchor.y) > 0.01) {
        const nuevo = buildLdesvioRamal(
          ld.id,
          ld.label || ldId,
          ld.net,
          anchor.x,
          anchor.y,
          x2,
          y2,
          ld.diametro,
          Number(ld.piso) || 0,
          data.scaleM || 0.5,
          ld.bloqueado,
        );
        Object.assign(ld, nuevo);
        dirty = true;
      }
    }
  }
  return dirty;
}

/** Caché por planId de los planos leídos en una migración: leerPlano parsea cada plano una vez, para no releer el superior por cada fantasma/bajante.
 * Ej: 3 fantasmas del mismo superior → un loadData y dos lecturas desde caché. */
const cachePlanos = new Map<string, LocalGhostDrawingData>();

/** Lee un plano y cachea su documento por planId para toda la migración, para no releer el mismo superior por cada fantasma.
 * Ej: leerPlano(501) dos veces → misma referencia; tras un guardado externo, invalidarPlanoCache(501) antes de releer. */
export function leerPlano(planId: string | number): LocalGhostDrawingData {
  const k = String(planId);
  let d = cachePlanos.get(k);
  if (!d) {
    d = loadData(planId);
    cachePlanos.set(k, d);
  }
  return d;
}

export function limpiarCachePlanos(): void {
  cachePlanos.clear();
}

/** Borra la copia cacheada de un plano porque el guardado ya no coincide con storage: sin esto, leerPlano devolvería el doc rancio.
 * Ej: tras guardar 501 por fuera de leerPlano → invalidarPlanoCache(501) y la próxima lectura relee. */
export function invalidarPlanoCache(planId: string | number): void {
  cachePlanos.delete(String(planId));
}

/** Re-ancla fantasmas layout-2 a la posición actual de su bajante origen en otro piso (tras recalibrar en otro dispositivo) y devuelve true si movió alguno, para que el aviso no quede corrido.
 * Ej: origen movido +20 píxeles en X en su piso → ghost local se traslada +20 en X y devuelve true. */
export function reanclarGhostsLayout2(data: LocalGhostDrawingData, pid: string): boolean {
  let dirty = false;
  for (const g of data.crossFloorGhosts || []) {
    if (g.layout !== 2 || !g.sourcePlanId || g.sourcePlanId === pid) continue;
    const src = leerPlano(g.sourcePlanId).bajantes?.find((b) => b.id === g.sourceBajanteId);
    if (!src) continue;
    const xy = aFrameDe({ x: src.x ?? g.x, y: src.y ?? g.y }, g.sourcePlanId, pid);
    if (g.x !== xy.x || g.y !== xy.y) {
      g.x = xy.x;
      g.y = xy.y;
      dirty = true;
    }
  }
  return dirty;
}
