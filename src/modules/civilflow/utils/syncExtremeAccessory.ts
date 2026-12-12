import { loadFromStorage, saveToStorage } from '../services/storageService.ts';
import { esRedAparatosPresion, propagarAparatosPresion } from './propagation';
import {
  HYDRO_DATA_STORAGE_KEY,
  TRAZOS_PREFIX,
  APARATOS_BY_TRAMO_KEY,
  GAS_ACC_KEY,
} from '../constants/storage-keys.ts';
import type { SyncPlanInput } from './drawingSync.ts';
import { writeHydroDrawingSync } from './drawingSync.ts';
import { emitAparatosClear } from './fixtureEvents.ts';

interface LocalDrawingData {
  ts?: number;
  ramales?: Array<{
    id?: string;
    net?: string;
    accesorioInicio?: string;
    accesorioFin?: string;
    diametro?: string;
    diametroInicio?: string;
    diametroFin?: string;
  }>;
  [key: string]: unknown;
}

interface HidroAccesorios {
  accesorios?: Record<string, number>;
  [key: string]: unknown;
}

function isSyncableAcc(acc: string): boolean {
  return !!acc;
}

/** Busca un ramal en el dibujo de un plano confirmado y devuelve su diámetro y su red (san (Sanitaria)
 *  si el ramal no declara red). Ej: plano sin confirmar o ramal ausente → null, sin leer el dibujo. */
function findRamalInPlan(
  plan: SyncPlanInput,
  ramalId: string,
): { planId: string | number; diam: string; net: string; data: LocalDrawingData } | null {
  if (!plan || plan.status !== 'confirmed') return null;
  const key = TRAZOS_PREFIX + plan.id;
  const raw = loadFromStorage<LocalDrawingData | null>(key, null);
  if (!raw) return null;
  const data = raw;
  const ramal = (data.ramales || []).find((r) => r.id === ramalId);
  if (!ramal) return null;
  const diam = ramal.diametroFin || ramal.diametroInicio || ramal.diametro || '';
  const net = ramal.net || 'san';
  return { planId: plan.id, diam, net, data };
}

/** Suma o resta un accesorio gas (Gas) en su mapa de conteos y borra la clave si el conteo queda
 *  ≤ 0. Ej: delta −1 sobre un conteo de 1 elimina ese accesorio del ramal. */
function bumpGasAccesorio(ramalId: string, acc: string, delta: number): void {
  const rawGas =
    loadFromStorage<Record<string, Record<string, number>> | null>(GAS_ACC_KEY, null) || {};
  const entry = rawGas[ramalId] || {};
  const accesorios = { ...entry };
  const cur = accesorios[acc] || 0;
  const next = cur + delta;
  if (next <= 0) {
    delete accesorios[acc];
  } else {
    accesorios[acc] = next;
  }
  if (Object.keys(accesorios).length === 0) {
    if (ramalId in rawGas) {
      const copy = { ...rawGas };
      delete copy[ramalId];
      saveToStorage(GAS_ACC_KEY, copy);
    }
  } else {
    rawGas[ramalId] = accesorios;
    saveToStorage(GAS_ACC_KEY, rawGas);
  }
}

/** Suma/resta un accesorio en el mapa hidráulico del tramo (HYDRO_DATA_STORAGE_KEY) y borra la fila si queda en cero. Ej: +1 codo45 en ac_RAC2_P1. */
export function bumpHidroAccesorio(
  netId: string,
  acc: string,
  delta: number,
  ramalId: string,
  planId: string | number,
): void {
  const hidroKey = `${netId}_${ramalId}_${planId}`;
  const rawHidro =
    loadFromStorage<Record<string, HidroAccesorios> | null>(HYDRO_DATA_STORAGE_KEY, null) || {};
  const entry = rawHidro[hidroKey] || {};
  const accesorios = { ...(entry.accesorios || {}) };
  const cur = accesorios[acc] || 0;
  const next = cur + delta;
  if (next <= 0) {
    delete accesorios[acc];
  } else {
    accesorios[acc] = next;
  }
  if (Object.keys(accesorios).length === 0) {
    if (hidroKey in rawHidro) {
      const copy = { ...rawHidro };
      delete copy[hidroKey];
      saveToStorage(HYDRO_DATA_STORAGE_KEY, copy);
    }
  } else {
    rawHidro[hidroKey] = { ...entry, accesorios };
    saveToStorage(HYDRO_DATA_STORAGE_KEY, rawHidro);
  }
}

/** Tras escribir conteos af (Agua Fria)/ac (Agua Caliente): propaga herencia aguas abajo (idempotente). */
function dispararPropagacion(netId: string): void {
  if (esRedAparatosPresion(netId)) propagarAparatosPresion(netId);
}

/** Suma/resta un aparato al conteo del ramal (extremo y cuerpo suman igual). */
export function bumpAparatoCount(
  netId: string,
  ramalId: string,
  planId: string | number,
  aparatoId: string,
  delta: number,
): void {
  const storeKey = `${netId}_${ramalId}_${planId}`;
  const all =
    loadFromStorage<Record<string, Record<string, number>>>(APARATOS_BY_TRAMO_KEY, {}) || {};
  const cur = { ...(all[storeKey] || {}) };
  const val = (cur[aparatoId] || 0) + delta;
  if (val <= 0) {
    delete cur[aparatoId];
  } else {
    cur[aparatoId] = val;
  }
  if (Object.keys(cur).length === 0) {
    delete all[storeKey];
  } else {
    all[storeKey] = cur;
  }
  saveToStorage(APARATOS_BY_TRAMO_KEY, all);
  dispararPropagacion(netId);
}

/** Un aparato san (Sanitaria)/ll (Lluvias) por ramal (reemplaza el anterior; directo a storage). */
export function setSingleAparatoCount(
  netId: string,
  ramalId: string,
  planId: string | number,
  aparatoId: string,
): void {
  const storeKey = `${netId}_${ramalId}_${planId}`;
  const all =
    loadFromStorage<Record<string, Record<string, number>>>(APARATOS_BY_TRAMO_KEY, {}) || {};
  const cur = { ...(all[storeKey] || {}) };
  const hadPrev = Object.keys(cur).find((k) => k !== aparatoId && (cur[k] || 0) > 0);
  if (hadPrev) delete cur[hadPrev];
  cur[aparatoId] = 1;
  for (const k of Object.keys(cur)) if (!cur[k]) delete cur[k];
  if (Object.keys(cur).length === 0) delete all[storeKey];
  else all[storeKey] = cur;
  saveToStorage(APARATOS_BY_TRAMO_KEY, all);
  dispararPropagacion(netId);
}

/** Al cambiar el aparato de un extremo (p.ej. lavamanos→inodoro): resta el viejo y suma el nuevo en TODOS los planos donde viva el ramal, y refresca las tablas (emitAparatosClear). */
export function syncExtremeAparatoToCounts(
  ramalId: string,
  oldApp: string,
  newApp: string,
  plans: SyncPlanInput[],
): void {
  if ((oldApp || '') === (newApp || '')) return;
  let touched = false;
  for (const plan of plans) {
    if (!plan || plan.status !== 'confirmed') continue;
    const found = findRamalInPlan(plan, ramalId);
    if (!found) continue;
    if (oldApp) bumpAparatoCount(found.net, ramalId, found.planId, oldApp, -1);
    if (newApp) bumpAparatoCount(found.net, ramalId, found.planId, newApp, +1);
    touched = true;
  }
  if (touched) {
    try {
      emitAparatosClear();
    } catch {
      /* ignore */
    }
  }
}

/** Mueve el conteo de un aparato de un tramo a otro (split/merge de ramales): −1 en el origen, +1 en el destino, misma red y piso. */
export function moveAparatoCount(
  netId: string,
  fromId: string,
  toId: string,
  planId: string | number,
  appId: string,
): void {
  bumpAparatoCount(netId, fromId, planId, appId, -1);
  bumpAparatoCount(netId, toId, planId, appId, +1);
  dispararPropagacion(netId);
  try {
    emitAparatosClear();
  } catch {
    /* ignore */
  }
}

/** Mueve todas las UC (Unidades de Consumo) de un ramal a otro (reparte al invertir flujo). */
export function moveAllAparatoCounts(
  netId: string,
  fromId: string,
  toId: string,
  planId: string | number,
): void {
  const fromKey = `${netId}_${fromId}_${planId}`;
  const toKey = `${netId}_${toId}_${planId}`;
  const all =
    loadFromStorage<Record<string, Record<string, number>>>(APARATOS_BY_TRAMO_KEY, {}) || {};
  const src = all[fromKey];
  if (!src || Object.keys(src).length === 0) return;
  const dst = { ...(all[toKey] || {}) };
  for (const [appId, n] of Object.entries(src)) {
    dst[appId] = (dst[appId] || 0) + n;
  }
  const copy = { ...all };
  delete copy[fromKey];
  copy[toKey] = dst;
  saveToStorage(APARATOS_BY_TRAMO_KEY, copy);
  dispararPropagacion(netId);
  try {
    emitAparatosClear();
  } catch {
    /* ignore */
  }
}

/** Fija el conteo a un valor exacto (SET idempotente: sin sifones fantasma al re-seleccionar). */
export function setAparatoCountValue(
  netId: string,
  ramalId: string,
  planId: string | number,
  aparatoId: string,
  value: number,
): void {
  const storeKey = `${netId}_${ramalId}_${planId}`;
  const all =
    loadFromStorage<Record<string, Record<string, number>>>(APARATOS_BY_TRAMO_KEY, {}) || {};
  const cur = { ...(all[storeKey] || {}) };
  if (value > 0) cur[aparatoId] = value;
  else delete cur[aparatoId];
  if (Object.keys(cur).length === 0) delete all[storeKey];
  else all[storeKey] = cur;
  saveToStorage(APARATOS_BY_TRAMO_KEY, all);
}

/** Nº de glifos sifón vivos de un ramal (extremos + accMed) — verdad del conteo 'sif'. */
export function contarSifonesDe(ramal: unknown): number {
  const r = (ramal ?? {}) as {
    accesorioInicio?: string;
    accesorioFin?: string;
    accMed?: Record<string, unknown>;
  };
  let n = 0;
  if (r.accesorioInicio === 'sifon') n++;
  if (r.accesorioFin === 'sifon') n++;
  if (r.accMed) for (const v of Object.values(r.accMed)) if (v === 'sifon') n++;
  return n;
}

/** Al cambiar un accesorio de extremo (codo, sifón…): aplica el delta en gas_accesorios (clave SIN planId — una sola vez aunque el ramal viva en varios pisos) y en el mapa hidráulico por piso. nSifonVivos corrige los sifones reales cuando el doc está desfasado. */
export function syncExtremeAccessoryToHidroData(
  ramalId: string,
  _field: 'accesorioInicio' | 'accesorioFin',
  oldVal: string,
  newVal: string,
  plans: SyncPlanInput[],
  nSifonVivos?: number,
): void {
  if (oldVal === newVal) return;

  // gas_accesorios usa clave SIN planId (un solo contador por ramal): si el mismo id existe
  // en varios pisos, el loop aplicaría el delta N veces sobre la misma clave. El bump de gas
  // se aplica UNA sola vez; el hidro conserva su sync por piso (su clave sí lleva planId).
  let gasBumpOld = false;
  let gasBumpNew = false;

  for (const plan of plans) {
    if (!plan || plan.status !== 'confirmed') continue;
    const found = findRamalInPlan(plan, ramalId);
    if (!found) continue;

    const isGas = found.net === 'gas';

    if (isSyncableAcc(oldVal)) {
      if (isGas) {
        if (!gasBumpOld) {
          bumpGasAccesorio(ramalId, oldVal, -1);
          gasBumpOld = true;
        }
      } else {
        bumpHidroAccesorio(found.net, oldVal, -1, ramalId, found.planId);
      }
    }
    if (isSyncableAcc(newVal)) {
      if (isGas) {
        if (!gasBumpNew) {
          bumpGasAccesorio(ramalId, newVal, +1);
          gasBumpNew = true;
        }
      } else {
        bumpHidroAccesorio(found.net, newVal, +1, ramalId, found.planId);
      }
    }

    // Auto-sif IDEMPOTENTE por nº de glifos vivos (SET, no bump): re-seleccionar el accesorio
    // en el dropdown sumaba +1 cada vez y el sifón quedaba contado de más (orig. usuario).
    if (oldVal === 'sifon' || newVal === 'sifon') {
      const n = nSifonVivos ?? (newVal === 'sifon' ? 1 : 0);
      setAparatoCountValue(found.net, ramalId, found.planId, 'sif', n);
    }

    found.data.ts = Date.now();
    saveToStorage(TRAZOS_PREFIX + found.planId, found.data);
    writeHydroDrawingSync(plans);
  }
  if (typeof window !== 'undefined') {
    emitAparatosClear();
  }
}
