import type { LocalGhostDrawingData } from './crossFloorStorage.ts';

// Predicado compartido — un ramal conector Ldesvio es una ayuda de dibujo propiedad de su
// bajante origen (id `LD_<bajanteId>`), no una tubería hidráulica. Todo constructor de tablas,
// escáner de conectividad y pase de renumeración debe excluirlo, o se filtra a las tablas de
// diseño como un tramo falso (y el pase de renumeración incluso lo renombra a un `RS\d+` con
// apariencia real).
export function isLdesvioRamalId(id: string | null | undefined): boolean {
  return !!id && id.startsWith('LD_');
}

/** Si la copia de la nube llegó sin las piezas de asociación, las recupera de la copia local (los XFG (fantasma entrepisos), LD_ (ramal desvio entrepisos) y anillos que sí están guardados) — sin esto, esas piezas se perderían al cargar desde la BD (Base de Datos).
 *  Ej: falta el fantasma de BAN1 en la BD pero está en local → lo copia y devuelve true; si la desasociación es posterior al ts (marca de tiempo en ms) local → no toca nada y devuelve false. */
export function restaurarAsociacionesDesdeLocal<T extends object>(local: unknown, db: T): boolean {
  if (typeof local === 'string') {
    try {
      local = JSON.parse(local);
    } catch {
      return false;
    }
  }
  if (!local || typeof local !== 'object') return false;
  const l = local as LocalGhostDrawingData & { ts?: number };
  const d = db as {
    /** Fecha en que se desasoció (corta la recuperación desde copias viejas): si es posterior al ts (marca de tiempo en ms) local, esas piezas no se resucitan. Ej: marca 2000 con caché local en 1000 → no restaura. */
    asocsClearedTs?: number;
    crossFloorGhosts?: Array<{ id: string }>;
    ramales?: Array<{ id: string }>;
    bajantes?: Array<{
      id?: string;
      desplazamientos?: Record<string, unknown>;
      ghostData?: Record<string, unknown>;
    }>;
  };
  // GATE por marca: si la BD registra una desasociación POSTERIOR a la caché local
  // (local.ts < asocsClearedTs), esas piezas fueron borradas legítimamente DESPUÉS de que
  // la caché se copiara — no resucitar. Sin marca, o caché más nueva que la marca
  // (edición posterior a la desasociación), restaurar: blind-spot layout-2 sigue cubierto.
  if (typeof d.asocsClearedTs === 'number') {
    const lts = typeof l.ts === 'number' ? l.ts : 0;
    if (lts < d.asocsClearedTs) return false;
  }
  let changed = false;
  // Fantasmas XFG que faltan en BD.
  const lGhosts = l.crossFloorGhosts || [];
  if (lGhosts.length) {
    const dbIds = new Set((d.crossFloorGhosts || []).map((g) => g.id));
    const faltan = lGhosts.filter((g) => !dbIds.has(g.id));
    if (faltan.length) {
      d.crossFloorGhosts = [...(d.crossFloorGhosts || []), ...faltan];
      changed = true;
    }
  }
  // Ramales Ldesvio que faltan en BD.
  const lLds = (l.ramales || []).filter((r) => isLdesvioRamalId(r.id));
  if (lLds.length) {
    const dbRamIds = new Set((d.ramales || []).map((r) => r.id));
    const faltan = lLds.filter((r) => !dbRamIds.has(r.id));
    if (faltan.length) {
      d.ramales = [...(d.ramales || []), ...faltan];
      changed = true;
    }
  }
  // Anillo (desplazamientos) + ghostData por bajante.
  for (const lb of l.bajantes || []) {
    if (!lb.desplazamientos || Object.keys(lb.desplazamientos).length === 0) continue;
    const dbB = (d.bajantes || []).find((x) => x.id === lb.id);
    if (!dbB) {
      // Chain 2: la BD ni siquiera tiene el bajante (renumerado/escrito desde otro
      // dispositivo) — copiarlo COMPLETO desde la caché local, anillo incluido; sin esto
      // el anillo se perdía y el sweep borraba el LD_ huérfano.
      d.bajantes = [...(d.bajantes || []), { ...lb }];
      changed = true;
      continue;
    }
    const dbKeys = Object.keys(dbB.desplazamientos || {});
    const lKeys = Object.keys(lb.desplazamientos);
    if (lKeys.some((k) => !dbKeys.includes(k))) {
      dbB.desplazamientos = { ...lb.desplazamientos, ...(dbB.desplazamientos || {}) };
      if (lb.ghostData) dbB.ghostData = { ...lb.ghostData, ...(dbB.ghostData || {}) };
      changed = true;
    }
  }
  return changed;
}
