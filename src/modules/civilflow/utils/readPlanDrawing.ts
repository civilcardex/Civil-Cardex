import { TRAZOS_PREFIX } from '../constants/storage-keys.ts';
import type { DrawingData, RawElement } from './drawingSyncTypes.ts';

/**
 * Cache de docs parseados por plan (performance: los paneles de lluvias re-leían los
 * 30 pisos ×4-6 JSON.parse por render). Invalidación POR VALOR del raw: si el doc
 * cambió (autosave, otra pestaña, clear), el string difiere y re-parsea — sin hooks
 * de invalidación. Tope FIFO de 40 pisos: el heap de 30 docs ≈ decenas de MB, acotado.
 */
const CACHE_MAX = 40;
const cache = new Map<string, { raw: string; data: unknown }>();

function cacheGet(planId: string, raw: string): unknown | undefined {
  const hit = cache.get(planId);
  if (hit && hit.raw === raw) {
    // Refrescar posición FIFO (Map mantiene orden de inserción).
    cache.delete(planId);
    cache.set(planId, hit);
    return hit.data;
  }
  return undefined;
}

function cachePut(planId: string, raw: string, data: unknown): void {
  if (cache.size >= CACHE_MAX) {
    const masViejo = cache.keys().next().value;
    if (masViejo != null) cache.delete(masViejo);
  }
  cache.set(planId, { raw, data });
}

/**
 * Overlay en memoria del doc vivo por plano: el autosave/carga lo registran ANTES del
 * espejo local; si el espejo falla (cuota), las tablas no leen un dibujo viejo rancio.
 * Ej: espejo no escrito pero memoria con ts mayor → leerDocDePlan gana la memoria.
 */
const memoria = new Map<string, { ts: number; data: unknown }>();

// Marca del doc: `ts` o `updatedAt` (0 si no hay ninguna); sin marca en ninguno manda el espejo.
function tsDe(doc: unknown): number {
  if (!doc || typeof doc !== 'object') return 0;
  const o = doc as { ts?: unknown; updatedAt?: unknown };
  const t = Number(o.ts ?? o.updatedAt ?? 0);
  return Number.isFinite(t) ? t : 0;
}

/** Registra el doc vivo de un plano (snapshot del autosave o doc cargado de BD). */
export function registrarDocEnMemoria(planId: string | number, doc: unknown): void {
  if (!doc || typeof doc !== 'object') return;
  const clave = String(planId);
  if (memoria.size > 40 && !memoria.has(clave)) {
    const masViejo = memoria.keys().next().value;
    if (masViejo != null) memoria.delete(masViejo);
  }
  memoria.set(clave, { ts: tsDe(doc), data: doc });
}

/**
 * Olvida el overlay en memoria y el parseo cacheado de un plano. Sin esto, retirar
 * el espejo local (clearLocalWorkspace: logout, borrado, cambio de proyecto)
 * dejaba la copia en memoria viva: leerDocDePlan seguía devolviendo el dibujo
 * anterior para un plano cuyo doc local ya no existe.
 */
export function invalidarDocDePlan(planId: string | number): void {
  const clave = String(planId);
  memoria.delete(clave);
  cache.delete(clave);
}

/**
 * Invalida las copias en memoria y el parseo cacheado de TODOS los planos, salvo los
 * de `vigentes` (si se pasa). Cubre las copias que nunca llegaron al espejo local
 * (primer guardado falló por cuota): recorrer solo las claves de localStorage las
 * dejaba vivas tras el cierre de sesión.
 */
export function invalidarDocsDePlan(vigentes?: ReadonlySet<string> | null): void {
  for (const k of [...memoria.keys()]) if (!vigentes?.has(k)) memoria.delete(k);
  for (const k of [...cache.keys()]) if (!vigentes?.has(k)) cache.delete(k);
}

/**
 * Lee el doc de un plano del storage (fuente única, cache por valor del raw, tope FIFO 40).
 * Devuelve null si no existe o está roto; si el overlay en memoria es más nuevo, gana él.
 * Ej: doc corrupto en el espejo sin memoria → null (el llamador puede re-descargar de BD).
 */
export function leerDocDePlan<T = unknown>(planId: string | number): T | null {
  const clave = String(planId);
  const mem = memoria.get(clave);
  let raw: string | null;
  try {
    // Lectura directa (loadFromStorage ya parsea — aquí el parse es nuestro, cacheado).
    raw = localStorage.getItem('civilflow_' + TRAZOS_PREFIX + clave);
  } catch {
    return (mem?.data as T | undefined) ?? null;
  }
  if (!raw) return (mem?.data as T | undefined) ?? null;
  const hit = cacheGet(clave, raw);
  let data: unknown;
  if (hit !== undefined) {
    data = hit;
  } else {
    try {
      data = JSON.parse(raw);
    } catch {
      return (mem?.data as T | undefined) ?? null;
    }
    cachePut(clave, raw, data);
  }
  if (mem && mem.ts > tsDe(data)) return mem.data as T;
  return data as T;
}

/** Prepara un dibujo nuevo desde la copia vigente. Ej: cambiar Ø en R1 conserva R2 aunque solo esté en memoria. */
export function prepararEdicionRamales(
  planId: string,
  editar: (ramal: RawElement) => RawElement,
): DrawingData | null {
  const doc = leerDocDePlan<DrawingData>(planId);
  const anteriores = doc?.ramales;
  if (!doc || !anteriores) return null;
  const ramales = anteriores.map(editar);
  if (ramales.every((ramal, i) => ramal === anteriores[i])) return null;
  return { ...doc, ramales, ts: Math.max(Date.now(), tsDe(doc) + 1) };
}
