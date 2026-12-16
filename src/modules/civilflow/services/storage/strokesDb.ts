// Sync de trazos con Supabase: cola por plano, merge con disco, usuario cacheado y carga.
// Extraído verbatim de storageService.
import { devError } from '../../../../utils/devError.ts';
import { emitErrorGuardado } from '../../../../utils/saveEvents.ts';
import { supabase } from '../../../../lib/supabase';
import {
  getWorkspaceWriteAccess,
  hasConfirmedProjectWriteAccess,
  notifyWorkspaceWriteRejected,
  reportWorkspaceSave,
  type WorkspaceWriteScope,
} from '../../../../lib/subscriptions/writeAccess.ts';
import {
  TRAZOS_PREFIX,
  APARATOS_BY_TRAMO_KEY,
  HYDRO_DATA_STORAGE_KEY,
  GAS_ACC_KEY,
} from '../../constants/storage-keys.ts';
import {
  getActiveProyectoId,
  loadFromStorage,
  localGanaABdPorTs,
  removeFromStorage,
  saveToStorage,
  type PlanTrazos,
} from './localStorage.ts';
import type { SupabaseRow } from './planRowMappers.ts';
import { emitSanSync, emitHidroSync, EV_STORAGE } from '../../utils/fixtureEvents.ts';
import { countKey } from '../../utils/keys.ts';
import { journalTrazos } from './strokesJournal.ts';
import { prepararPayloadPlano } from './planPayload.ts';
import {
  trazosDocHasContent,
  trazosLocalGanaABdVacia,
  trazosBdGanaALocalVacia,
  arbitrarCarga,
  type DecisionCarga,
} from './strokesArbitration.ts';
import { crearColaGuardadoTrazos } from './strokesSaveQueue.ts';

import type { PlanoRamal, PlanoBajante } from '../../lib/PlanoEngine/PlanoState.ts';
import {
  rowToRamal,
  rowToBajante,
  rowToArea,
  rowToDim,
  rowToTextAnnot,
  rowToGuideLine,
  rowToGhost,
} from './planRowMappers.ts';

export { trazosDocHasContent, trazosLocalGanaABdVacia, trazosBdGanaALocalVacia, arbitrarCarga };
export type { DecisionCarga };

/** Avisa que el guardado a BD (Base de Datos) salió bien para apagar la alerta roja del visor.
 * Ej: tras subir el plano 501 dispara el evento 'civilflow_bd_save_ok'. */
function emitBdSaveOk(): void {
  try {
    window.dispatchEvent(new CustomEvent('civilflow_bd_save_ok'));
  } catch {
    /* sin window (tests) */
  }
}

// El arbitraje de carga (anti-vacío + `ts`) vive en strokesArbitration.ts; aquí se re-exporta
// para no romper la superficie que `storageService.ts` y los tests ya importan desde este módulo.

// Cola por plano: el RPC es destructivo (borra y reinserta colecciones) y hay decenas de
// llamadores fire-and-forget (autosave, escritores cross-floor, copiar plano). Dos pushes
// en vuelo para el mismo plano podían aterrizar en orden arbitrario y dejar el doc viejo
// último en BD. Los pushes de planos DISTINTOS siguen en paralelo.
// Cola de 1: mientras un push está en vuelo solo se guarda el ÚLTIMO doc pedido (los
// intermedios se pisan entre sí) — N ediciones rápidas producen 1–2 RPC y la BD recibe
// el estado final, nunca uno intermedio viejo.
function claveBorrador(scope: WorkspaceWriteScope, planoId: string): string {
  return `plano_borrador_rescate_${scope.userId}:${scope.proyectoId}:${planoId}`;
}

function conservarBorrador(scope: WorkspaceWriteScope, planoId: string, datos: unknown): void {
  const clave = claveBorrador(scope, planoId);
  const doc = typeof datos === 'string' ? (JSON.parse(datos) as PlanTrazos) : datos;
  const previo = loadFromStorage<PlanTrazos | null>(clave, null);
  const ts = (doc as PlanTrazos | null)?.ts;
  const ok = localGanaABdPorTs(previo?.ts, ts) || saveToStorage(clave, doc);
  reportWorkspaceSave(scope, planoId, ok ? 'draft' : 'draft-failed');
}

/** Recupera el borrador de rescate de un plano de esta cuenta al volver a editarlo, para no perder trabajo pausado.
 * Ej: loadPausedFlowDraft('P1','501') → PlanTrazos guardado, o null sin sesión, sin proyecto activo o sin acceso confirmado. */
export async function loadPausedFlowDraft(
  proyectoId: string,
  planoId: string,
): Promise<PlanTrazos | null> {
  const user = await cachedSupabaseUser();
  if (!user || proyectoId !== getActiveProyectoId()) return null;
  const scope: WorkspaceWriteScope = { modulo: 'flow', proyectoId, userId: user.id };
  if (!hasConfirmedProjectWriteAccess(scope)) return null;
  return loadFromStorage(claveBorrador(scope, planoId), null);
}

// ÚNICA cola de guardado de la app: la secuencia por plano (un envío en vuelo + el último
// pendiente) vive en strokesSaveQueue.ts; aquí solo se captura proyecto/generación al pedir
// el guardado y se inyecta el envío real (`doSaveTrazosToDB`).
const colaGuardadoTrazos = crearColaGuardadoTrazos((planoId, envio) =>
  doSaveTrazosToDB(planoId, envio.data, envio.proyectoId, envio.generacion),
);

/** Pide guardar los trazos de un plano en la BD (Base de Datos) por su cola: un pedido reemplaza al pendiente para que no aterricen fuera de orden.
 * Cada doc lleva ts (marca de tiempo en ms); sube por RPC (llamada a procedimiento remoto de Supabase) save_plano_data con LWW (ultima escritura gana).
 * Ej: saveTrazosToDB('501',{ramales:[...],ts:Date.now()}) → true si subió; false si no pudo (no siempre deja borrador). */
export function saveTrazosToDB(planoId: string, data: unknown): Promise<boolean> {
  return colaGuardadoTrazos.encolar(String(planoId), {
    data,
    proyectoId: getActiveProyectoId(),
    generacion: generacionAuth,
  });
}

/** Envío real de la cola: valida generación/proyecto tomados al pedirlo, frena el push vacío que borraría el piso y sube por RPC (llamada a procedimiento remoto de Supabase) save_plano_data con LWW (ultima escritura gana); nunca lanza.
 * Ej: pedido 501 con proyecto A y ya abierto B → false sin tocar la BD (Base de Datos); el doc queda en borrador de rescate. */
async function doSaveTrazosToDB(
  planoId: string,
  data: unknown,
  proyectoId: string | null,
  generacion: number,
): Promise<boolean> {
  try {
    if (generacion !== generacionAuth) return false;
    // Caja negra (solo DEV): toda intención de push queda anotada con conteos + quién llamó.
    journalTrazos('db', planoId, data);
    // Los ids de plano son numéricos (Date.now*1000+rand). Un uuid aquí es un plano fantasma
    // (estado de sesión contaminado): bloquear antes del RPC — el RPC espera bigint.
    if (!/^\d+$/.test(planoId)) {
      devError('storageService saveTrazosToDB: planoId no numérico descartado', planoId);
      journalTrazos('db-block', planoId, data, 'planoId-no-numerico');
      return false;
    }
    // Tumba anti-vacío (antes del check de sesión: abort barato): el RPC borra y re-inserta
    // TODAS las colecciones del piso. Un payload sin contenido (engine a medio hidratar,
    // guardado en la ventana de cambio de piso, escritor cross-floor sobre caché ausente...)
    // con ts fresco borraba el piso en BD y el árbitro de carga lo consolidaba. Si la caché
    // local aún tiene contenido, un push vacío es un defecto de origen: se aborta y se avisa.
    // (El borrado legítimo converge: el autosave ya vació la caché local, así que el push
    // vacío siguiente sí pasa.)
    if (!trazosDocHasContent(data)) {
      const local = loadFromStorage<unknown>(TRAZOS_PREFIX + planoId, null);
      if (trazosDocHasContent(local)) {
        devError(
          'storageService saveTrazosToDB: push vacío bloqueado sobre caché con contenido',
          planoId,
        );
        emitErrorGuardado(
          'vacio',
          'Guardado a BD abortado: el trabajo está vacío pero el plano tiene datos guardados.',
        );
        journalTrazos('db-block', planoId, data, 'vacio-con-cache-llena');
        return false;
      }
    }

    const user = await cachedSupabaseUser();
    if (generacion !== generacionAuth) return false;
    if (!user) {
      emitErrorGuardado('sin-sesion', 'No hay sesión activa en Supabase.');
      journalTrazos('db-block', planoId, data, 'sin-sesion');
      return false;
    }

    if (!proyectoId) {
      emitErrorGuardado(
        'sin-proyecto',
        'No hay proyecto activo seleccionado (clave ' + 'de proyecto ausente).',
      );
      journalTrazos('db-block', planoId, data, 'sin-proyecto');
      return false;
    }
    const scope: WorkspaceWriteScope = { modulo: 'flow', proyectoId, userId: user.id };
    if (getWorkspaceWriteAccess(scope) !== 'allowed') {
      conservarBorrador(scope, planoId, data);
      return false;
    }
    if (getActiveProyectoId() !== proyectoId) {
      saveToStorage(`plano_borrador_rescate_${user.id}:${planoId}`, data);
      return false;
    }

    const id = Number(planoId);
    if (!Number.isFinite(id)) {
      emitErrorGuardado('plano-invalido', `Id de plano no numérico: ${planoId}`);
      return false;
    }

    const { payload, ts } = prepararPayloadPlano(planoId, data, proyectoId, user.id);

    /* Last-write-wins (ped. usuario 2026-11-24): el guardado local SIEMPRE pisa la nube —
     *  sin reloj de concurrencia (p_updated_at null = sin check en el servidor). El wrapper
     *  save_plano_data es el LWW; el árbitro de carga (ts + anti-vacío) decide quién se ve. */
    const { error } = await supabase.rpc('save_plano_data', {
      p_plano_id: id,
      p_data: payload,
    });
    if (generacion !== generacionAuth) return false;
    if (error) {
      if (notifyWorkspaceWriteRejected(scope, error)) conservarBorrador(scope, planoId, data);
      devError('storageService saveTrazosToDB rpc:', error.message);
      journalTrazos('db-block', planoId, data, `rpc: ${error.message}`);
      emitErrorGuardado('rpc', error.message);
      return false;
    }
    const clave = claveBorrador(scope, planoId);
    const borrador = loadFromStorage<PlanTrazos | null>(clave, null);
    if (!localGanaABdPorTs(borrador?.ts, ts)) {
      if (borrador) removeFromStorage(clave);
      reportWorkspaceSave(scope, planoId, 'saved');
    }
    emitBdSaveOk();
    return true;
  } catch (e) {
    devError('storageService saveTrazosToDB exception:', e);
    emitErrorGuardado('excepcion', e instanceof Error ? e.message : String(e));
    journalTrazos(
      'db-block',
      planoId,
      data,
      `excepcion: ${e instanceof Error ? e.message : String(e)}`,
    );
    return false;
  }
}

// ponytail: cache Supabase user to avoid a network auth.getUser() round-trip on every plan load.
// La caché se invalida en CUALQUIER cambio de estado de auth (logout, refresh de token, cambio
// de usuario) — sin eso, un null capturado antes de restaurar la sesión dejaba todos los
// guardados en sin-sesion hasta recargar (y un logout/login escribía con el user_id viejo).
let _cachedUserPromise: Promise<{ id: string } | null> | null = null;
let generacionAuth = 0;
function cachedSupabaseUser(): Promise<{ id: string } | null> {
  if (!_cachedUserPromise) {
    _cachedUserPromise = supabase.auth
      .getUser()
      // getUser() NUNCA rechaza: un error de auth llega RESUELTO en el valor `error` (con
      // user null). Sin esta inspección, ese null quedaba cacheado para siempre y todos los
      // guardados caían en sin-sesion hasta recargar (el .catch solo limpia en throw).
      .then(({ data: { user }, error }) => {
        if (error) {
          _cachedUserPromise = null; // un fallo transitorio no queda cacheado
          return null;
        }
        return user || null;
      })
      .catch((e) => {
        _cachedUserPromise = null; // un fallo transitorio no queda cacheado
        throw e;
      });
  }
  return _cachedUserPromise;
}
// optional chaining: los mocks de test construyen auth mínimo sin este listener
supabase.auth.onAuthStateChange?.((event) => {
  _cachedUserPromise = null;
  if (event === 'SIGNED_OUT') generacionAuth++;
});

/** Reinicia la cola en memoria para aislar tests: un pendiente del test anterior no debe cruzar al siguiente.
 * Sin reloj de versión en cliente bajo LWW (ultima escritura gana). Ej: con encolar(501) pendiente → su promesa se cierra false. */
export function resetConcurrenciaParaTest(): void {
  colaGuardadoTrazos.reiniciar();
}

function agregaEnlace(lista: string[], id: string): void {
  if (id && !lista.includes(id)) lista.push(id);
}

/** Carga el documento completo de un plano desde la BD (Base de Datos) vía RPC (llamada a procedimiento remoto de Supabase) `get_plano_data`; devuelve `null` sin sesión, con proyecto/sesión cambiados en vuelo o ante fallo (no lanza).
 *  Además fusiona en `localStorage` aparatos/accesorios y, si cambiaron, dispara `EV_STORAGE`/`emitSanSync`/`emitHidroSync` para que las tablas UC (Unidades de Consumo)/UD (Unidades de Desague) no queden en cero.
 *  Ej: `loadTrazosFromDB('501')` → `{ v: 6, ts, ramales, bajantes, ... }` o `null`. */
export async function loadTrazosFromDB(planoId: string): Promise<PlanTrazos | null> {
  try {
    const proyectoId = getActiveProyectoId();
    const generacion = generacionAuth;
    const vigente = () => generacion === generacionAuth && proyectoId === getActiveProyectoId();
    const user = await cachedSupabaseUser();
    if (!user || !vigente()) return null;

    const id = Number(planoId);
    if (!Number.isFinite(id)) return null;

    const { data, error } = await supabase.rpc('get_plano_data', { p_plano_id: id });
    if (!vigente()) return null;
    if (error) {
      devError('storageService loadTrazosFromDB:', error.message);
      return null;
    }
    if (!data || !data.plano) {
      return null;
    }

    const result = data as {
      plano?: {
        version?: number;
        ts?: string;
        scale_m?: number;
        defined_scale_m?: number;
        active_net?: string;
        zoom?: number;
        off_x?: number;
        off_y?: number;
        line_width?: number;
      };
      bajantes?: SupabaseRow[];
      ramales?: SupabaseRow[];
      bajante_conexiones?: {
        origen_client_id: string;
        destino_client_id: string;
        tipo: 'recibe' | 'alimenta' | 'descarga';
      }[];
      areas?: SupabaseRow[];
      dimensiones?: SupabaseRow[];
      anotaciones_texto?: SupabaseRow[];
      lineas_guia?: SupabaseRow[];
      fantasmas_entrepisos?: SupabaseRow[];
    };
    const plano = result.plano || {};
    const bajantes = (result.bajantes ?? []).map(rowToBajante);
    const conexiones = (result.bajante_conexiones ?? []) as {
      origen_client_id: string;
      destino_client_id: string;
      tipo: 'recibe' | 'alimenta' | 'descarga';
    }[];
    const byClientId = new Map<string, PlanoBajante>(
      bajantes.map((b: PlanoBajante): [string, PlanoBajante] => [b.id, b]),
    );
    for (const c of conexiones) {
      const origen = byClientId.get(c.origen_client_id);
      if (!origen) continue;
      // Unión sin repetir: los enlaces bajante→bajante llegan por `bajante_conexiones` y los
      // ids de RAMAL por `asoc_links` (columna que el RPC sí guarda completa). Un mismo id
      // puede estar en las dos fuentes → una sola vez.
      if (c.tipo === 'recibe') agregaEnlace(origen.recibeDeIds, c.destino_client_id);
      else if (c.tipo === 'alimenta') agregaEnlace(origen.alimentaIds, c.destino_client_id);
      else if (c.tipo === 'descarga') origen.descargaEnId = c.destino_client_id;
    }

    const work: PlanTrazos = {
      v: plano.version,
      ts: plano.ts ? new Date(plano.ts).getTime() : undefined,
      scaleM: plano.scale_m,
      definedScaleM: plano.defined_scale_m,
      activeNet: plano.active_net,
      zoom: plano.zoom,
      offX: plano.off_x,
      offY: plano.off_y,
      lineWidth: plano.line_width,
      ramales: (result.ramales ?? []).map(rowToRamal),
      bajantes,
      areas: (result.areas ?? []).map(rowToArea),
      dims: (result.dimensiones ?? []).map(rowToDim),
      textAnnots: (result.anotaciones_texto ?? []).map(rowToTextAnnot),
      guideLines: (result.lineas_guia ?? []).map(rowToGuideLine),
      crossFloorGhosts: (result.fantasmas_entrepisos ?? []).map(rowToGhost),
      nptLevels: [],
      nets: [],
    };
    // Devolvemos los fixtures y accesorios hidro/gas que viajan en la BD por cada ramal a los
    // mapas de localStorage que FixturesPanel.tsx / GasDesign.tsx realmente leen
    // (APARATOS_BY_TRAMO_KEY / HYDRO_DATA_STORAGE_KEY / GAS_ACC_KEY) — si no, un plano cargado
    // fresco en otro dispositivo/sesión mostraría el panel Aparatos vacío pese a que la BD
    // tiene los datos.
    const existingAparatos = loadFromStorage<Record<string, Record<string, number>>>(
      APARATOS_BY_TRAMO_KEY,
      {},
    );
    let aparatosChanged = false;
    const mergedAparatos = { ...existingAparatos };
    const existingHidro = loadFromStorage<
      Record<string, { accesorios: Record<string, number>; Lh: number }>
    >(HYDRO_DATA_STORAGE_KEY, {});
    let hidroChanged = false;
    const mergedHidro = { ...existingHidro };
    const existingGas = loadFromStorage<Record<string, Record<string, number>>>(GAS_ACC_KEY, {});
    let gasChanged = false;
    const mergedGas = { ...existingGas };
    for (const b of bajantes as PlanoBajante[]) {
      if (!b.fixtures || Object.keys(b.fixtures).length === 0) continue;
      const apKey = countKey(b.net, b.id, planoId);
      if (!mergedAparatos[apKey]) {
        mergedAparatos[apKey] = b.fixtures;
        aparatosChanged = true;
      }
    }
    for (const r of (work.ramales ?? []) as PlanoRamal[]) {
      // Los stubs sintéticos de calentador (AC-01-{calId}, persistidos por saveTrazosToDB
      // para que los fixtures de la bajante CALENTn sobrevivan) deben volver bajo la clave que
      // el builder de stubs/FixturesPanel realmente leen: `ac_<calId>_<planoId>` — no
      // `ac_AC-01-<calId>_<planoId>` (regla en countKey).
      const apKey = countKey(r.net, r.id, planoId);
      if (r.fixtures && Object.keys(r.fixtures).length > 0 && !mergedAparatos[apKey]) {
        mergedAparatos[apKey] = r.fixtures;
        aparatosChanged = true;
      }
      if (
        r.hydroAcc &&
        (Object.keys(r.hydroAcc.accesorios ?? {}).length > 0 || (r.hydroAcc.Lh ?? 0) > 0) &&
        !mergedHidro[apKey]
      ) {
        mergedHidro[apKey] = r.hydroAcc;
        hidroChanged = true;
      }
      if (r.gasAcc && Object.keys(r.gasAcc).length > 0 && !mergedGas[apKey]) {
        mergedGas[apKey] = r.gasAcc;
        gasChanged = true;
      }
    }
    if (aparatosChanged) saveToStorage(APARATOS_BY_TRAMO_KEY, mergedAparatos);
    if (hidroChanged) saveToStorage(HYDRO_DATA_STORAGE_KEY, mergedHidro);
    if (gasChanged) saveToStorage(GAS_ACC_KEY, mergedGas);
    // Los mapas recién fusionados se escriben con saveToStorage (que no dispara eventos) — si la
    // app ya montó sus tramos/UC leyendo un mapa vacío o viejo (dispositivo con caché limpia o
    // desactualizada), las tablas de diseño quedan con los conteos en cero hasta que algo vuelva
    // a disparar EV_STORAGE/sync. Se notifica aquí mismo para reconstruirlos con los datos de la
    // BD sin esperar a una edición manual. Mismo patrón de eventos que networkSanitary.ts.
    if (aparatosChanged || hidroChanged || gasChanged) {
      window.dispatchEvent(new Event(EV_STORAGE));
      emitSanSync();
      emitHidroSync();
    }
    return work;
  } catch (e) {
    devError('storageService loadTrazosFromDB exception:', e);
    return null;
  }
}
