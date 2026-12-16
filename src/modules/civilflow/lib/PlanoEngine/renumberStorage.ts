import { loadFromStorage, saveToStorage } from '../../services/storageService.ts';
import {
  APARATOS_BY_TRAMO_KEY,
  APARATOS_HEREDADOS_KEY,
  APARATOS_HEREDADOS_TRIB_KEY,
  HYDRO_DATA_STORAGE_KEY,
} from '../../constants/storage-keys.ts';
import { devError } from '../../../../utils/devError.ts';
import { mezclarMax } from '../../utils/propagation/counting.ts';
import { isPlanKeyFor, renombrarIdEnClave } from '../../utils/keys.ts';

/** Acceso inyectable al guardado del renumerado: en la app usa el almacenamiento
 *  real y en tests una copia en memoria, para probar sin tocar datos.
 *  Ej: `{ load: (k, d) => datos[k] ?? d, save: (k, v) => { datos[k] = v; } }`. */
export interface AlmacenRedes {
  load<T>(clave: string, defecto: T): T;
  save(clave: string, valor: unknown): void;
}
export const almacenDefecto = (): AlmacenRedes => ({
  load: (clave, defecto) => loadFromStorage(clave, defecto),
  save: (clave, valor) => saveToStorage(clave, valor),
});

/** Mueve una clave de un libro guardado de `from` a `to`; sin entrada en `from` o con claves iguales no hace nada; si `to` existe fusiona con `fusion` o con el máximo por aparato, para no duplicar UD (Unidades de Desague) al reconvertir.
 *  Ej: migrarClave(APARATOS_BY_TRAMO_KEY, 'af_R1_p1', 'af_T1_p1'). */
export function migrarClave<T>(
  key: string,
  from: string,
  to: string,
  fusion?: (dst: T, src: T) => T,
  almacen: AlmacenRedes = almacenDefecto(),
): void {
  try {
    const all = (almacen.load(key, {}) as Record<string, T>) || {};
    const src = all[from];
    if (src === undefined || from === to) return;
    if (all[to] === undefined) {
      all[to] = src;
    } else {
      // Mismo ramal, dos copias del conteo (p. ej. clave vieja resucitada por el estado
      // stale de FixturesPanel): MAX por aparato.
      all[to] = fusion
        ? fusion(all[to], src)
        : (mezclarMax(
            all[to] as unknown as Record<string, number>,
            src as unknown as Record<string, number>,
          ) as unknown as T);
    }
    delete all[from];
    almacen.save(key, all);
  } catch (e) {
    devError('PlanoEngine:', e);
  }
}

/** Borra las claves del piso cargado de un libro que ya no apuntan a un ramal vivo
 *  de la red renumerada (prefijo dado): otras redes, tributarios, Ldesvio (LD_, ramal
 *  desvio entrepisos) y bajantes tienen otro prefijo y no se tocan. Ej: tras borrar RS2,
 *  la clave san_RS2_<piso> sale del libro de aparatos. */
export function limpiarClavesHuerfanas(
  almacen: AlmacenRedes,
  storageKey: string,
  ownPlan: string | number | null | undefined,
  netId: string,
  pfx: string,
  keepIds: Set<string>,
): void {
  try {
    const data = almacen.load(storageKey, {}) as Record<string, unknown>;
    let changed = false;
    for (const k of Object.keys(data)) {
      // Solo claves del piso cargado: las de otros pisos no se tocan aunque el id no
      // exista aquí (cada piso numera RS1..RSn por su cuenta).
      if (!isPlanKeyFor(k, ownPlan)) continue;
      const segs = k.split('_');
      // Solo limpiar huérfanos de ramales de esta red (prefijo pfx, ej. RS, RALL).
      // No borrar tributarios (T...), Ldesvio (LD_...), ni bajantes (BAN...), que tienen otro prefijo.
      if (
        segs.length >= 2 &&
        segs[0] === netId &&
        segs[1].startsWith(pfx) &&
        !keepIds.has(segs[1])
      ) {
        delete data[k];
        changed = true;
      }
    }
    if (changed) almacen.save(storageKey, data);
  } catch (e) {
    devError('PlanoEngine:', e);
  }
}

/** Migrador de claves de UN renumerado de ramales: lee cada libro una sola vez, aplica
 *  los cambios en memoria por ramal y graba cada libro tocado una sola vez al final.
 *  Ej: `const m = crearMigradorDeClaves(almacen, planId); m.migrarClaves(clave, 'RS3', 'RS2'); m.guardarCambios();` */
export function crearMigradorDeClaves(
  almacen: AlmacenRedes,
  ownPlan: string | number | null | undefined,
): {
  migrarClaves: (storageKey: string, oldId: string, newId: string) => void;
  guardarCambios: () => void;
} {
  // Los blobs se leen UNA vez por renumerado: antes, `migrateKeys` hacía load+save por
  // CADA ramal (5 blobs × N ramales = 200 JSON.parse del blob COMPLETO en un solo clic;
  // con 50 KB por blob eran ~10 MB de parseo). Ahora se mutan en memoria y se graban
  // una vez al final.
  const STORES_A_MIGRAR = [
    'aparatos_by_tramo_v2',
    'tramo_hidro_data_v3',
    'gas_accesorios',
    APARATOS_HEREDADOS_KEY,
    APARATOS_HEREDADOS_TRIB_KEY,
  ];
  const storeCache = new Map<string, Record<string, unknown>>();
  const storeDirty = new Set<string>();
  for (const sk of STORES_A_MIGRAR) {
    try {
      storeCache.set(sk, almacen.load(sk, {}) as Record<string, unknown>);
    } catch {
      storeCache.set(sk, {});
    }
  }
  const migrarClaves = (storageKey: string, oldId: string, newId: string) => {
    try {
      const data = storeCache.get(storageKey);
      if (!data) return;
      let changed = false;
      for (const k of Object.keys(data)) {
        // Solo claves del piso cargado: renombrar RS4→RS1 aquí no debe mover ni fusionar
        // `san_RS4_<otroPlano>` ni `san_T1RS4_<otroPlano>` (los labels de tributario se
        // repiten por piso).
        if (!isPlanKeyFor(k, ownPlan)) continue;
        const newK = renombrarIdEnClave(k, oldId, newId);
        const isTributarySuffix = newK != null && !k.split('_').includes(oldId);
        if (newK) {
          // Si la clave destino ya existe (colisión), FUSIONAR sumando conteos
          if (
            data[newK] &&
            data[k] &&
            typeof data[newK] === 'object' &&
            typeof data[k] === 'object'
          ) {
            const target = data[newK] as Record<string, unknown>;
            const source = data[k] as Record<string, unknown>;
            const merged: Record<string, unknown> = { ...target };
            for (const [sk, sv] of Object.entries(source)) {
              if (
                sk === 'accesorios' &&
                typeof sv === 'object' &&
                sv !== null &&
                typeof merged[sk] === 'object' &&
                merged[sk] !== null
              ) {
                const accTarget = merged[sk] as Record<string, number>;
                const accSource = sv as Record<string, number>;
                const accMerged: Record<string, number> = { ...accTarget };
                for (const [ak, av] of Object.entries(accSource))
                  accMerged[ak] = (accMerged[ak] || 0) + ((av as number) || 0);
                merged[sk] = accMerged;
              } else if (typeof sv === 'number' && typeof merged[sk] === 'number') {
                merged[sk] = (merged[sk] as number) + (sv as number);
              } else if (merged[sk] === undefined) {
                merged[sk] = sv;
              } else if (
                typeof sv === 'object' &&
                sv !== null &&
                typeof merged[sk] === 'object' &&
                merged[sk] !== null
              ) {
                merged[sk] = { ...(merged[sk] as object), ...(sv as object) };
              } else {
                if (typeof sv === 'number' && typeof merged[sk] === 'number')
                  merged[sk] = (merged[sk] as number) + (sv as number);
                else merged[sk] = sv;
              }
            }
            data[newK] = merged;
          } else if (!data[newK]) {
            data[newK] = data[k];
          } else if (isTributarySuffix) {
            // Colisión de tributario: fusionar como arriba (ya manejado), si no hay colisión ya se copió
            // Si existe colisión y no es objeto (raro), sumar si son números
            if (typeof data[newK] === 'number' && typeof data[k] === 'number') {
              (data[newK] as number) = (data[newK] as number) + (data[k] as number);
            }
          }
          delete data[k];
          changed = true;
        }
      }
      if (changed) storeDirty.add(storageKey);
    } catch (e) {
      devError('PlanoEngine:', e);
    }
  };
  // Un solo guardado por blob (antes: uno por ramal).
  const guardarCambios = () => {
    for (const sk of storeDirty) {
      const data = storeCache.get(sk);
      if (data) almacen.save(sk, data);
    }
  };
  return { migrarClaves, guardarCambios };
}

/** Pasa las claves de UD (Unidades de Desague) e hidráulica del piso cargado del id
 *  viejo del montante al nuevo, incluidas las del LDesvio (LD_, ramal desvio entrepisos).
 *  Ej: al pasar MAF2 a MAF1, af_MAF2_<piso> queda en af_MAF1_<piso>. */
export function migrarClavesDeMontante(
  almacen: AlmacenRedes,
  netId: string,
  thisPlanId: string,
  oldId: string,
  newId: string,
): void {
  // Claves de UDs del piso cargado siguen al renombre (aparatos asignados al montante y
  // la clave del LDesvio): sin esto el renombrado perdía sus aparatos y el id reutilizado
  // nacía con la carga del borrado.
  try {
    const aparatos = almacen.load<Record<string, Record<string, number>>>(
      APARATOS_BY_TRAMO_KEY,
      {},
    );
    const hidro = almacen.load<Record<string, unknown>>(HYDRO_DATA_STORAGE_KEY, {});
    const sujeto = (k: string): string | null => {
      const pre = `${netId}_`;
      if (k.startsWith(`${pre}${oldId}_`)) return k.replace(`${pre}${oldId}_`, `${pre}${newId}_`);
      if (k.startsWith(`${pre}LD_${oldId}_`))
        return k.replace(`${pre}LD_${oldId}_`, `${pre}LD_${newId}_`);
      return null;
    };
    let toco = false;
    for (const store of [aparatos, hidro] as Array<Record<string, unknown>>) {
      for (const k of Object.keys(store)) {
        // Solo claves del piso cargado: renumerar MAF2 en A no debe mover
        // `af_MAF1_<planB>` (mismo patrón que _renumberRamales arriba).
        if (!isPlanKeyFor(k, thisPlanId)) continue;
        const nk = sujeto(k);
        if (!nk) continue;
        if (!store[nk]) {
          store[nk] = store[k];
          delete store[k];
          toco = true;
        } else {
          // El destino YA existe (clave huérfana del montante borrado): se fusiona por
          // máximo y se borra la clave vieja. Antes no se copiaba NADA: el montante nuevo
          // conservaba su clave vieja y la clave del borrado quedaba con sus conteos.
          const dst = store[nk] as Record<string, number>;
          const src = store[k] as Record<string, number>;
          const out = { ...dst };
          for (const [k2, v2] of Object.entries(src)) {
            out[k2] = Math.max(Number(out[k2]) || 0, Number(v2) || 0);
          }
          store[nk] = out;
          delete store[k];
          toco = true;
        }
      }
    }
    if (toco) {
      almacen.save(APARATOS_BY_TRAMO_KEY, aparatos);
      almacen.save(HYDRO_DATA_STORAGE_KEY, hidro);
    }
  } catch (e) {
    devError('[RENUMBER] claves de montante:', e);
  }
}
