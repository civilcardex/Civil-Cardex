import type { PlanMeta } from '../lib/shared/projectTypes.ts';

/** Plano cuya restauración falló: su meta completa + el motivo (afecta el texto del botón
 *  REINTENTAR). Ej: motivo 'descarga' → el PDF no bajó de la nube; 'guardado' → bajó pero
 *  IndexedDB lo rechazó. */
export interface PlanFallido extends PlanMeta {
  motivo: 'descarga' | 'guardado';
}

/** Upsert de metas por id preservando el orden del primer origen (la meta entrante actualiza,
 *  los nuevos se anexan). Ej: [1,2] + [3,2] → [1,2,3] — el 2 se refresca, no se duplica. */
export function upsertMetas(prev: PlanMeta[], entrantes: PlanMeta[]): PlanMeta[] {
  if (entrantes.length === 0) return prev;
  const entrantesPorId = new Map(entrantes.map((m) => [m.id, m]));
  const actualizados = prev.map((m) => entrantesPorId.get(m.id) ?? m);
  const conocidos = new Set(prev.map((m) => m.id));
  const nuevos = entrantes.filter((m) => !conocidos.has(m.id));
  return [...actualizados, ...nuevos];
}

/** UNIÓN de metas conocidas del proyecto: los vivos (estado más fresco: nombre/nivel editados
 *  en pantalla) ganan sobre los canónicos, y los fallidos cierran el hueco. Orden estable:
 *  canónicos primero, extras detrás. Ej: canónicos [1,2,3] + vivos [1,2] + fallido [3] → los
 *  3 metas — persistir solo los vivos BORRABA el 3 de cf_planos (H-05). */
export function unionMetas(
  canonicos: PlanMeta[],
  vivos: PlanMeta[],
  fallidos: PlanMeta[],
): PlanMeta[] {
  const porId = new Map<number, PlanMeta>();
  for (const v of vivos) porId.set(v.id, v);
  for (const c of canonicos) if (!porId.has(c.id)) porId.set(c.id, c);
  for (const f of fallidos) if (!porId.has(f.id)) porId.set(f.id, f);
  const idsEnOrden = canonicos.map((m) => m.id);
  for (const id of porId.keys()) if (!idsEnOrden.includes(id)) idsEnOrden.push(id);
  return idsEnOrden.map((id) => porId.get(id)!);
}

/** Fila de la lista "Cargados": un plano vivo (con su PDF) o un fallido (solo meta, sin
 *  archivo — se pinta con REINTENTAR en vez de VER). */
export type FilaPlano<T> = { clase: 'cargado'; plan: T } | { clase: 'fallido'; meta: PlanFallido };

/** Mezcla planos vivos y fallidos EN SU POSICIÓN del orden canónico (la meta original); los
 *  que no tienen posición canónica (agregados nuevos) van al final en su orden propio.
 *  Ej: canónico [1,2,3], vivos [1,3], fallido [2] → [vivo1, fallido2, vivo3]. */
export function filasDePlanos<T extends { id: number }>(
  confirmados: T[],
  fallidos: PlanFallido[],
  ordenCanonico: number[],
): FilaPlano<T>[] {
  const vivosPorId = new Map(confirmados.map((p) => [p.id, p]));
  const fallidosPorId = new Map(fallidos.map((f) => [f.id, f]));
  const filas: FilaPlano<T>[] = [];
  const usados = new Set<number>();
  for (const id of ordenCanonico) {
    if (vivosPorId.has(id)) {
      filas.push({ clase: 'cargado', plan: vivosPorId.get(id)! });
      usados.add(id);
    } else if (fallidosPorId.has(id)) {
      filas.push({ clase: 'fallido', meta: fallidosPorId.get(id)! });
      usados.add(id);
    }
  }
  for (const p of confirmados) {
    if (!usados.has(p.id)) filas.push({ clase: 'cargado', plan: p });
  }
  for (const f of fallidos) {
    if (!usados.has(f.id)) filas.push({ clase: 'fallido', meta: f });
  }
  return filas;
}
