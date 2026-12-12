// Recolección de basura de claves de conteos: TODO el estado mutable del sync vive aquí
// (co-localizado — partirlo entre hermanos lo rompe). Extraído verbatim de drawingSync.
import { loadFromStorage, saveToStorage } from '../services/storageService.ts';
import {
  TRAZOS_PREFIX,
  GAS_ACC_KEY,
  APARATOS_BY_TRAMO_KEY,
  HYDRO_DATA_STORAGE_KEY,
} from '../constants/storage-keys.ts';
import type { RawElement, SyncPlanInput, TraceData } from './drawingSyncTypes.ts';
import { hasNumericPlanSuffix, isOrphanKey } from './drawingSyncBuilders.ts';
import { loadGasAcc, saveGasAcc, type GasAccMap } from '../components/fixturesStorage.ts';

let _loadedLive: { planId: string; ids: Set<string>; ts: number } | null = null;

// Ventana de gracia del GC: los elementos dibujados hace menos de un autosave (debounce
// 1500ms) aún no están NI en la caché de trazos (de donde sale validKeys) NI en los ids vivos
// registrados (se refrescan en el autosave). Durante la ventana, nada del piso cargado se
// borra; el próximo sync (ya con autosave dentro) los re-evalúa con datos reales.
const GC_GRACE_MS = 4000;

/** Apunta qué elementos están vivos en el piso abierto: el limpiador de basura (GC) no toca sus claves aunque la caché vaya atrasada. */
export function setSyncLoadedLiveIds(planId: string | number | null, ids: string[]): void {
  _loadedLive =
    planId == null ? null : { planId: String(planId), ids: new Set(ids), ts: Date.now() };
}

// Pisos cuya caché de trazos escribió ESTA sesión (autosave, guardado manual, prefetch
// desde BD). El GC solo borra claves de pisos elegibles: el cargado (guard de ids vivos)
// o uno fresco de esta sesión. Con caché vieja (cuota llena, otra sesión, crash) no se
// borra nada de ese piso — ese era el borrado de UDs del piso 2 (orig. usuario).
const freshTrazosPlans = new Set<string>();

/** Marca que la copia guardada de un piso la escribió ESTA sesión (para el limpiador de basura eso la hace confiable). */
export function markPlanTrazosFresh(planId: string | number | null | undefined): void {
  if (planId == null || planId === 'work') return;
  freshTrazosPlans.add(String(planId));
}

// Pisos cuyo CONTENIDO se leyó al menos una vez en esta sesión (loadTrazosForPlan devolvió
// true). Un autosave con snapshot VACÍO sobre un piso que nunca cargó contenido es la firma
// de la carrera de apertura (cache limpiada + carga de BD no llegada + _dirty espurio): ese
// 0/0 jamás debe pisar la BD. Con contenido ya cargado, el vaciado legítimo (borrar todo)
// sigue permitido.
const loadedContentPlans = new Set<string>();

/** Marca que el piso entró al motor CON contenido (llamar cuando la carga devuelve true). */
export function markPlanContentLoaded(planId: string | number | null | undefined): void {
  if (planId == null || planId === 'work') return;
  loadedContentPlans.add(String(planId));
}

/** ¿El contenido de este piso cargó alguna vez en esta sesión? */
export function planContentLoaded(planId: string | number | null | undefined): boolean {
  if (planId == null) return false;
  return loadedContentPlans.has(String(planId));
}

/** Respaldo de lo último que borró el limpiador de basura (una sola entrada; si algo desapareció, se puede recuperar de aquí). */
const GC_BAK_KEY = 'gc_bak_ultimo';

/** ¿Se puede borrar esta clave? Solo si el piso cargado ya lleva un rato guardado (gracia) o lo escribió esta sesión; las claves legacy sin número de piso siempre valen. */
function canDeleteKey(key: string): boolean {
  if (!hasNumericPlanSuffix(key)) return true;
  const suffix = key.slice(key.lastIndexOf('_') + 1);
  if (_loadedLive && suffix === _loadedLive.planId) {
    if (Date.now() - _loadedLive.ts < GC_GRACE_MS) return false;
    return true;
  }
  return freshTrazosPlans.has(suffix);
}

import { countKey as fixtureStoreKey } from './keys.ts';

interface FixtureCarrier {
  id?: unknown;
  net?: unknown;
  fixtures?: Record<string, number>;
  hydroAcc?: { accesorios?: Record<string, number>; Lh?: number };
  gasAcc?: Record<string, number>;
}

/** Recupera desde los planos guardados las claves de aparatos que falten (nunca pisa las que ya existen). */
export function reanclarClavesDesdeTrazosLocales(plans: SyncPlanInput[]): number {
  if (!Array.isArray(plans) || plans.length === 0) return 0;
  const mergedAparatos = loadFromStorage<Record<string, Record<string, number>>>(
    APARATOS_BY_TRAMO_KEY,
    {},
  );
  const mergedHidro = loadFromStorage<
    Record<string, { accesorios: Record<string, number>; Lh: number }>
  >(HYDRO_DATA_STORAGE_KEY, {});
  const mergedGas = loadFromStorage<Record<string, Record<string, number>>>(GAS_ACC_KEY, {});
  let aparatosChanged = false;
  let hidroChanged = false;
  let gasChanged = false;
  let restored = 0;
  for (const plan of plans) {
    if (!plan || plan.id === undefined) continue;
    let data = loadFromStorage<TraceData | null>(TRAZOS_PREFIX + plan.id, null);
    if (!data) continue;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data) as TraceData;
      } catch {
        continue;
      }
    }
    // Anti-resurrección (orig. usuario: Quitar/"-" sin efecto tras reentrar): la copia
    // `fixtures` de un RAMAL se escribe al CARGAR (BD) y nada la invalida al quitar el aparato
    // (el mapa es la verdad viva; el motor no la lee). Re-anclar esa copia stale devolvía el
    // conteo recién borrado en CADA sync — el símbolo sí desaparecía (campos del motor) pero la
    // cantidad y la tarjeta del menú volvían solas. Un ramal sin campo aparatoInicio/Fin ni
    // glifo de aparato (codo90rmSube/sifon en extremos) no puede tener aparato propio; los
    // espejos de salida y la herencia entre pisos (tampoco llevan campos) se re-escriben solos
    // desde su bajante dueño en el efecto de espejos del panel.
    // Anti-resurrección en la ventana del autosave (orig. usuario: "sigue pasando en ramales"):
    // tras borrar, el trazo LOCAL sigue stale (con el ramal borrado, sus campos y fixtures)
    // hasta el próximo saveWork (1.5 s). Si un sync corre en esa ventana (onDeleteHandler →
    // syncDrawings, panel de aparatos), el re-ancla por campos ve "aparato legítimo" y devuelve
    // la clave recién purgada. Para el piso CARGADO la verdad de vida es el engine (_loadedLive,
    // el mismo guard del GC): un id que ya no vive ahí NO se re-ancla. Para otros pisos no hay
    // verdad local — se conserva el comportamiento anterior.
    const elVivoEnCargado = (planIdStr: string, elId: string): boolean =>
      !_loadedLive || _loadedLive.planId !== planIdStr || _loadedLive.ids.has(elId);
    // codoReventilado CUENTA como portador (orig. usuario: inodoros perdían la asignación al
    // reingresar tras cambiar el codo90 por reventilado — el re-anclaje no lo reconocía y el
    // conteo san_<id>_<plan> no se restauraba desde fixtures).
    const ramalLlevaAparato = (r: FixtureCarrier & RawElement): boolean =>
      !!r.aparatoInicio ||
      !!r.aparatoFin ||
      r.accesorioInicio === 'codo90rmSube' ||
      r.accesorioFin === 'codo90rmSube' ||
      r.accesorioInicio === 'codoReventilado' ||
      r.accesorioFin === 'codoReventilado' ||
      r.accesorioInicio === 'sifon' ||
      r.accesorioFin === 'sifon';
    for (const r of (data.ramales || []) as (FixtureCarrier & RawElement)[]) {
      if (!r || typeof r.id !== 'string' || typeof r.net !== 'string') continue;
      if (!elVivoEnCargado(String(plan.id), r.id)) continue;
      const apKey = fixtureStoreKey(r.net, r.id, String(plan.id));
      if (
        r.fixtures &&
        Object.keys(r.fixtures).length > 0 &&
        !mergedAparatos[apKey] &&
        ramalLlevaAparato(r)
      ) {
        mergedAparatos[apKey] = { ...r.fixtures };
        aparatosChanged = true;
        restored++;
      }
      if (
        r.hydroAcc &&
        (Object.keys(r.hydroAcc.accesorios ?? {}).length > 0 || (r.hydroAcc.Lh ?? 0) > 0) &&
        !mergedHidro[apKey]
      ) {
        mergedHidro[apKey] = r.hydroAcc as {
          accesorios: Record<string, number>;
          Lh: number;
        };
        hidroChanged = true;
      }
      if (r.gasAcc && Object.keys(r.gasAcc).length > 0 && !mergedGas[apKey]) {
        mergedGas[apKey] = { ...r.gasAcc };
        gasChanged = true;
      }
    }
    // Bajantes sin guard: sus UDs (bombas/cajas, claves net_<id>_<plan>) no tienen campo
    // portador equivalente — la copia del trazo es su única vía de restauración.
    for (const b of (data.bajantes || []) as FixtureCarrier[]) {
      if (!b || typeof b.id !== 'string' || typeof b.net !== 'string') continue;
      if (!elVivoEnCargado(String(plan.id), b.id)) continue;
      const apKey = fixtureStoreKey(b.net, b.id, String(plan.id));
      if (b.fixtures && Object.keys(b.fixtures).length > 0 && !mergedAparatos[apKey]) {
        mergedAparatos[apKey] = { ...b.fixtures };
        aparatosChanged = true;
        restored++;
      }
    }
  }
  if (aparatosChanged) saveToStorage(APARATOS_BY_TRAMO_KEY, mergedAparatos);
  if (hidroChanged) saveToStorage(HYDRO_DATA_STORAGE_KEY, mergedHidro);
  if (gasChanged) saveToStorage(GAS_ACC_KEY, mergedGas);
  return restored;
}
/** ¿Es una clave `<net>_<id>[_<plan>]` del piso cargado con id vivo en el engine? */
function isLoadedLiveKey(key: string): boolean {
  if (!_loadedLive) return false;
  const last = key.lastIndexOf('_');
  if (last <= 0) return false;
  const suffix = key.slice(last + 1);
  if (!/^\d+$/.test(suffix) || suffix !== _loadedLive.planId) return false;
  const base = key.slice(0, last);
  const first = base.indexOf('_');
  const id = first > 0 ? base.slice(first + 1) : base;
  return _loadedLive.ids.has(id);
}

/** Huérfano con fecha del primer avistamiento: solo se borra si lleva ≥1500 ms apareciendo (así no se pelean dos rondas entre sí). */
const GC_ORPHAN_MIN_MS = 1500;
const orphanSuspects = new Map<string, number>();
/** Decide si una clave huérfana ya puede borrarse: solo tras seguir siéndolo durante ≥1500 ms; si
 *  dejó de ser huérfana, olvida el aviso. Ej: primer avistamiento → false; a los 1500 ms → true. */
function shouldDeleteOrphan(key: string, stillOrphan: boolean): boolean {
  if (!stillOrphan) {
    orphanSuspects.delete(key);
    return false;
  }
  const first = orphanSuspects.get(key);
  if (first !== undefined) {
    if (Date.now() - first >= GC_ORPHAN_MIN_MS) {
      orphanSuspects.delete(key);
      return true;
    }
    return false;
  }
  orphanSuspects.set(key, Date.now());
  return false;
}

/** Clave de aparato gas (Gas) de un área cuando la lista de áreas no está en caché: no se puede probar que sea basura, así que no se borra. */
function areaSinPruebaDeOrfandad(key: string, sinAreas: Set<string>): boolean {
  const m = /^gas_(AR\d+)_(\d+)$/.exec(key);
  return !!m && sinAreas.has(m[2]);
}

/** Borra las claves de conteos (UC/UD, accesorios de gas) cuyo elemento ya no existe en NINGÚN plano: con ventana de gracia de 4 s para el autosave y aborto si algún plano no es legible (borraría datos que vienen de la BD). */
export function performGarbageCollection(plans: SyncPlanInput[]) {
  if (!Array.isArray(plans) || plans.length === 0) return;
  const validKeys = new Set<string>();
  const validGasRamales = new Set<string>();
  const plansSinAreas = new Set<string>();
  for (const plan of plans) {
    if (!plan || plan.id === undefined) continue;
    const raw = loadFromStorage<TraceData | null>(TRAZOS_PREFIX + plan.id, null);
    if (!raw) {
      // Un plano sin trazos locales aún puede tener datos pendientes en la BD (recarga con
      // carga asíncrona, sesión sin guardar). Sin todos los planos legibles no se puede probar
      // que una clave sea huérfana; borrar aquí borra las UC/UD asignadas al recargar la página.
      return;
    }

    let data = raw;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data) as TraceData;
      } catch {
        continue;
      }
    }

    for (const r of data.ramales || []) {
      if (r && r.id && r.net) {
        // PUNTO 10: usar el MISMO mapeo de clave que reanclarClavesDesdeTrazosLocales y
        // loadTrazosFromDB (fixtureStoreKey) — el stub del calentador (`AC-01-<calId>`, net
        // 'ac') restaura `ac_<calId>_<plan>`, pero validKeys armaba `ac_AC-01-<calId>_<plan>`:
        // la clave era huérfana-para-GC y restaurable-para-reanclar → borrado/restauración en
        // CADA sync (ping-pong "GC sync: borradas" + Maximum update depth, orig. usuario).
        validKeys.add(fixtureStoreKey(r.net, r.id, String(plan.id)));
        if (r.net === 'gas') {
          validGasRamales.add(r.id);
          if (r.planId) validGasRamales.add(`gas_${r.id}_${r.planId}`);
        }
      }
    }

    for (const b of data.bajantes || []) {
      if (b && b.id && b.net) {
        validKeys.add(fixtureStoreKey(b.net, b.id, String(plan.id)));
        if (b.tipo === 'contador') {
          validKeys.add(`af_${b.id}_${plan.id}`);
        } else if (b.tipo === 'calentador') {
          validKeys.add(`ac_${b.id}_${plan.id}`);
        }
      }
    }

    // ÁREAS de sector (módulo Rejillas de ventilación): las claves gas_AR..._<plan> son
    // legítimas — sin esto el GC las borraba en cada sync (orig. usuario: "se resta uno o
    // se borra" al asignar aparatos al área desde el panel derecho).
    const areasRaw = (data as { areas?: unknown }).areas;
    if (!Array.isArray(areasRaw)) {
      // Sin campo areas en la caché no hay prueba de orfandad para gas_AR de este plan.
      plansSinAreas.add(String(plan.id));
    } else {
      for (const a of areasRaw as Array<{ id?: unknown; net?: unknown }>) {
        if (a && a.id && a.net) {
          validKeys.add(fixtureStoreKey(String(a.net), String(a.id), String(plan.id)));
        }
      }
    }
  }

  /** GC de un store de conteos: borra claves huérfanas (con backup). Devuelve el backup
   *  de lo borrado ({} si nada cambió) — el caller decide si persistir y loguear. */
  const limpiarStore = (
    storageKey: string,
    guardExtra?: (key: string) => boolean,
  ): Record<string, unknown> => {
    const raw = loadFromStorage<Record<string, unknown>>(storageKey, {});
    const bakDeleted: Record<string, unknown> = {};
    for (const key of Object.keys(raw)) {
      if (isLoadedLiveKey(key)) {
        orphanSuspects.delete(key);
        continue;
      }
      if (guardExtra && guardExtra(key)) continue;
      if (!canDeleteKey(key)) continue;
      if (!shouldDeleteOrphan(key, isOrphanKey(key, validKeys))) continue;
      bakDeleted[key] = raw[key];
      delete raw[key];
    }
    if (Object.keys(bakDeleted).length > 0) saveToStorage(storageKey, raw);
    return bakDeleted;
  };

  // 1+2. Clean APARATOS/HYDRO (guard extra en aparatos: áreas sin prueba de orfandad)
  const bakDeletedAparatos = limpiarStore(APARATOS_BY_TRAMO_KEY, (key) =>
    areaSinPruebaDeOrfandad(key, plansSinAreas),
  );
  const bakDeletedHidro = limpiarStore(HYDRO_DATA_STORAGE_KEY);

  // 3. Clean GAS_ACC_KEY (claves sin sufijo de plan: sin atribución, criterio anterior)
  const rawGas = loadFromStorage<Record<string, unknown>>(GAS_ACC_KEY, {});
  const bakDeletedGas: Record<string, unknown> = {};
  let gasChanged = false;
  for (const ramalId of Object.keys(rawGas)) {
    if (shouldDeleteOrphan(`gas:${ramalId}`, !validGasRamales.has(ramalId))) {
      bakDeletedGas[ramalId] = rawGas[ramalId];
      delete rawGas[ramalId];
      gasChanged = true;
    }
  }
  if (gasChanged) {
    saveToStorage(GAS_ACC_KEY, rawGas);
  }
  if (
    Object.keys(bakDeletedAparatos).length > 0 ||
    Object.keys(bakDeletedHidro).length > 0 ||
    gasChanged
  ) {
    // Backup de la última tanda borrada (sin log: la consola spameaba en cada sync — orig. usuario).
    saveToStorage(GC_BAK_KEY, {
      ts: Date.now(),
      aparatos: bakDeletedAparatos,
      hidro: bakDeletedHidro,
      gas: bakDeletedGas,
    });
  }
}

/** Poda los accesorios gas (Gas) de ramales que ya no existen (en disco y en vivo). */
export function podarGasAccPorPlanos(planos: readonly SyncPlanInput[]): {
  idsVivos: Set<string>;
  porDisco: GasAccMap | null;
} {
  const idsVivos = new Set<string>();
  for (const plano of planos) {
    if (!plano || plano.status !== 'confirmed') continue;
    try {
      const data = loadFromStorage<TraceData | null>(TRAZOS_PREFIX + String(plano.id), null);
      if (!data) continue;
      for (const r of data.ramales || []) {
        if (r.net === 'gas' && r.tipo !== 'tributario') idsVivos.add(String(r.id));
      }
    } catch {
      // ignorar
    }
  }
  const pruned = loadGasAcc();
  const prunedNext: GasAccMap = {};
  for (const id of idsVivos) {
    if (pruned[id]) prunedNext[id] = pruned[id];
  }
  if (Object.keys(prunedNext).length !== Object.keys(pruned).length) {
    saveGasAcc(prunedNext);
    return { idsVivos, porDisco: prunedNext };
  }
  return { idsVivos, porDisco: null };
}
