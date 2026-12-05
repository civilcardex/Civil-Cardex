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
import type { PlanoWorkData } from '../../lib/PlanoEngine/PlanoPersistence.ts';
import { dedupPorId, mergeBajanteDedup } from '../../lib/PlanoEngine/PlanoPersistence.ts';
import { claveBajante, dedupPorClave } from '../../utils/bajanteLocal.ts';
import {
  getActiveProyectoId,
  loadFromStorage,
  localGanaABdPorTs,
  removeFromStorage,
  saveToStorage,
  type PlanTrazos,
} from './localStorage.ts';
import type { CrossFloorGhost } from '../../lib/shared/crossFloorGhostTypes.ts';
import type { SupabaseRow } from './planRowMappers.ts';
import { emitSanSync, emitHidroSync, EV_STORAGE } from '../../utils/fixtureEvents.ts';
import { countKey } from '../../utils/keys.ts';
import { journalTrazos } from './strokesJournal.ts';
import type {
  PlanoRamal,
  PlanoBajante,
  PlanoArea,
  PlanoDimension,
  PlanoTextAnnotation,
  PlanoGuideLine,
} from '../../lib/PlanoEngine/PlanoState.ts';
import {
  ramalToRow,
  rowToRamal,
  bajanteToRow,
  rowToBajante,
  areaToRow,
  rowToArea,
  dimToRow,
  rowToDim,
  textAnnotToRow,
  rowToTextAnnot,
  guideLineToRow,
  rowToGuideLine,
  ghostToRow,
  rowToGhost,
} from './planRowMappers.ts';

/** Guardado a BD OK — apaga la alerta roja del visor (franja vuelve al estado normal). */
function emitBdSaveOk(): void {
  try {
    window.dispatchEvent(new CustomEvent('civilflow_bd_save_ok'));
  } catch {
    /* sin window (tests) */
  }
}

/**
 * Determina si un documento de trazos contiene al menos un elemento real en alguna de sus 7 colecciones.
 * Base de la tumba anti-vacío y del árbitro de carga: evita que un documento vacío con `ts` fresco borre un piso poblado en la BD (Base de Datos).
 * Ej: `trazosDocHasContent({ ramales: [{ id: 'R1' }] })` → `true`; `trazosDocHasContent({ ramales: [] })` → `false`.
 * @param doc documento crudo leído de localStorage o del RPC (llamada a procedimiento remoto de Supabase).
 * @returns `true` si alguna colección es un arreglo no vacío.
 */
export function trazosDocHasContent(doc: unknown): boolean {
  if (!doc || typeof doc !== 'object') return false;
  const d = doc as Record<string, unknown>;
  return [
    'ramales',
    'bajantes',
    'areas',
    'dims',
    'textAnnots',
    'guideLines',
    'crossFloorGhosts',
  ].some((k) => Array.isArray(d[k]) && (d[k] as unknown[]).length > 0);
}

/**
 * Regla anti-vacío al abrir un piso: la caché local con contenido gana sobre una copia vacía en BD (Base de Datos),
 * incluso si la BD trae un `ts` (marca de tiempo en ms) mayor por un vaciado accidental.
 * Ej: `trazosLocalGanaABdVacia({ ramales: [{ id: 'R1' }] }, { ramales: [] })` → `true`.
 * @param local documento guardado en caché local.
 * @param db documento devuelto por la BD (Base de Datos).
 * @returns `true` si la copia local debe prevalecer por tener contenido frente a una BD vacía.
 */
export function trazosLocalGanaABdVacia(local: unknown, db: unknown): boolean {
  return trazosDocHasContent(local) && !trazosDocHasContent(db);
}

/**
 * Espejo anti-vacío: la copia de BD (Base de Datos) con contenido gana sobre una caché local vacía o ausente,
 * incluso si el `ts` (marca de tiempo en ms) local es mayor; un borrado total legítimo solo prevalece tras subir el vacío a BD.
 * Ej: `trazosBdGanaALocalVacia({ ramales: [] }, { ramales: [{ id: 'R1' }] })` → `true`.
 * @param local documento guardado en caché local.
 * @param db documento devuelto por la BD (Base de Datos).
 * @returns `true` si la BD debe prevalecer por tener contenido frente a una caché vacía.
 */
export function trazosBdGanaALocalVacia(local: unknown, db: unknown): boolean {
  return trazosDocHasContent(db) && !trazosDocHasContent(local);
}

/**
 * Resultado de `arbitrarCarga` (coincide con las etiquetas del diario de trazos):
 * - `'bd'`: cargar la copia de BD (Base de Datos) en el motor y caché (BD más nueva, local ausente o local vacía frente a BD con contenido).
 * - `'local-contenido'`: conservar la caché local y re-subirla porque la BD llegó vacía.
 * - `'local-ts'`: conservar la caché local y re-subirla porque ambos lados son válidos pero `localTs > dbTs`.
 * - `'nada'`: empate de `ts` (o ambos vacíos); no sobrescribe ni re-sube hasta la próxima edición.
 */
export type DecisionCarga = 'bd' | 'local-contenido' | 'local-ts' | 'nada';

/**
 * Decide qué copia manda al abrir un piso combinando las reglas anti-vacío (primero) y el mayor `ts` (marca de tiempo en ms).
 * Complementa la política LWW (ultima escritura gana) de guardado: un vacío nunca pisa a una copia con datos.
 * Ej: local `ts: 1000` vs BD `ts: 2000` → `'bd'`; local con `R1` (`ts: 100`) vs BD vacía (`ts: 999`) → `'local-contenido'`; local `ts: 2000` vs BD `ts: 500` → `'local-ts'`; empate `1000 === 1000` → `'nada'`.
 * @param localData documento leído de localStorage (o `null`).
 * @param dbData documento devuelto por la BD (Base de Datos).
 * @param localTs marca de tiempo en ms de la copia local (`null`/`undefined` cuenta como `0`).
 * @param dbTs marca de tiempo en ms de la copia de BD (`null`/`undefined` cuenta como `0`).
 * @returns una de las 4 decisiones de carga que ejecuta `useStrokesLoader`.
 */
export function arbitrarCarga(
  localData: unknown,
  dbData: unknown,
  localTs: number | null | undefined,
  dbTs: number | null | undefined,
): DecisionCarga {
  const ganaLocal = trazosLocalGanaABdVacia(localData, dbData);
  const ganaBd =
    !ganaLocal &&
    (Number(dbTs ?? 0) > Number(localTs ?? 0) ||
      !localData ||
      trazosBdGanaALocalVacia(localData, dbData));
  if (ganaLocal) return 'local-contenido';
  if (ganaBd) return 'bd';
  if (localGanaABdPorTs(localTs, dbTs) && localData) return 'local-ts';
  return 'nada';
}

// Cola por plano: el RPC es destructivo (borra y reinserta colecciones) y hay decenas de
// llamadores fire-and-forget (autosave, escritores cross-floor, copiar plano). Dos pushes
// en vuelo para el mismo plano podían aterrizar en orden arbitrario y dejar el doc viejo
// último en BD. Los pushes de planos DISTINTOS siguen en paralelo.
// Cola de 1: mientras un push está en vuelo solo se guarda el ÚLTIMO doc pedido (los
// intermedios se pisan entre sí) — N ediciones rápidas producen 1–2 RPC y la BD recibe
// el estado final, nunca uno intermedio viejo.
interface TrazoPendiente {
  data: unknown;
  proyectoId: string | null;
  generacion: number;
  promesa: Promise<boolean>;
  resolver: (ok: boolean) => void;
}

const trazosSaveQueue = new Map<string, Promise<void>>();
const trazosPendientes = new Map<string, TrazoPendiente>();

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

/** Recupera el respaldo de un plano de esta cuenta al volver a editar. Ej: el plano 501 conserva el borrador tras renovar. */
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

/**
 * Encola y sube los trazos de un plano a Supabase vía RPC (llamada a procedimiento remoto de Supabase) `save_plano_data`,
 * bajo política vigente LWW (ultima escritura gana, decisión de producto 2026-12: sin UI de conflicto en CivilFlow; el RPC `save_plano_data_versioned` con token opaco `updated_at` existe en SQL pero no tiene llamadores en el cliente).
 * Aplica tumba anti-vacío (aborta si `data` viene vacío pero la caché local tiene datos), crea `plano_borrador_rescate_<uid>:<planoId>` si cambió de proyecto y nunca rechaza la promesa para no tumbar la cola de autosave: el consumidor escucha `emitErrorGuardado` y `civilflow_bd_save_ok`, y el borrador local queda intacto.
 * Ej: `saveTrazosToDB('501', { ramales: [...], ts: Date.now() })`.
 */
export function saveTrazosToDB(planoId: string, data: unknown): Promise<boolean> {
  const key = String(planoId);
  const proyectoId = getActiveProyectoId();
  const generacion = generacionAuth;

  // Ya hay un doc esperando turno: se reemplaza por el más nuevo (cola de 1). Todos los
  // llamadores comparten la promesa del pendiente vivo, que resuelve con el resultado del
  // ÚLTIMO estado enviado.
  const pendiente = trazosPendientes.get(key);
  if (pendiente) {
    pendiente.data = data;
    pendiente.proyectoId = proyectoId;
    pendiente.generacion = generacion;
    return pendiente.promesa;
  }

  let resolver!: (ok: boolean) => void;
  const promesa = new Promise<boolean>((res) => {
    resolver = res;
  });
  trazosPendientes.set(key, { data, proyectoId, generacion, promesa, resolver });

  // Un solo drenaje por plano: toma el pendiente, lo vacía y lo envía; si llegaron más
  // ediciones mientras el RPC estaba en vuelo, el bucle repite con la última.
  if (!trazosSaveQueue.has(key)) {
    // Caja con la promesa del drenaje: el finally la consulta por identidad después del
    // primer await (ya asignada) sin pelear con la inicialización de un `const`.
    const drenaje: { promesa: Promise<void> } = { promesa: Promise.resolve() };
    drenaje.promesa = (async () => {
      try {
        for (;;) {
          const siguiente = trazosPendientes.get(key);
          if (!siguiente) break;
          trazosPendientes.delete(key);
          siguiente.resolver(
            await doSaveTrazosToDB(
              planoId,
              siguiente.data,
              siguiente.proyectoId,
              siguiente.generacion,
            ),
          );
        }
      } finally {
        // Solo borra SU entrada: un reset de test pudo dejar paso a un drenaje nuevo.
        if (trazosSaveQueue.get(key) === drenaje.promesa) trazosSaveQueue.delete(key);
      }
    })();
    trazosSaveQueue.set(key, drenaje.promesa);
  }
  return promesa;
}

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

    const d = (data ?? {}) as Partial<PlanoWorkData>;

    // Los conteos de Aparato/UD y los accesorios hidro/gas solo viven en localStorage
    // (FixturesPanel.tsx / GasDesign.tsx, clave compuesta `${net}_${ramalId}_${planId}`) —
    // adjuntamos el mapa propio de cada ramal antes de sincronizar para que llegue a la BD
    // vía planos_ramales.fixtures / hydro_accesorios / gas_accesorios, en vez de perderse
    // fuera de este equipo.
    const aparatosMap = loadFromStorage<Record<string, Record<string, number>>>(
      APARATOS_BY_TRAMO_KEY,
      {},
    );
    const hidroMap = loadFromStorage<
      Record<string, { accesorios: Record<string, number>; Lh: number }>
    >(HYDRO_DATA_STORAGE_KEY, {});
    const gasMap = loadFromStorage<Record<string, Record<string, number>>>(GAS_ACC_KEY, {});
    // Dedup por id: un documento viejo con el mismo bajante/ramal DOS veces hacía que el RPC
    // fallara entero ("ON CONFLICT DO UPDATE cannot affect row a second time", 500) y ningún
    // dato del piso llegaba a la BD.
    const ramales = dedupPorId(
      ((d.ramales ?? []) as PlanoRamal[]).map((r) => {
        const apKey = countKey(r.net, r.id, planoId);
        const fixtures = aparatosMap[apKey];
        const hydroEntry = hidroMap[apKey];
        const hydroAcc =
          hydroEntry &&
          (Object.keys(hydroEntry.accesorios ?? {}).length > 0 || (hydroEntry.Lh ?? 0) > 0)
            ? hydroEntry
            : undefined;
        const gasEntry = gasMap[apKey];
        const gasAcc = gasEntry && Object.keys(gasEntry).length > 0 ? gasEntry : undefined;
        return fixtures || hydroAcc || gasAcc ? { ...r, fixtures, hydroAcc, gasAcc } : r;
      }),
    );
    // Los aparatos propios del calentador (asignados directo a la bajante CALENTn, clave
    // `ac_<calId>_<planoId>` o `af_<calId>_<planoId>`) no tienen un ramal real donde viajar —
    // el stub sintético AC-01-{calId} solo existe en la memoria de buildTramos. Se persiste aquí
    // para que los conteos sobrevivan a recarga/otro dispositivo; loadTrazosFromDB lo mapea de
    // vuelta a la clave del calentador.
    const ramalIds = new Set(ramales.map((r) => r.id));
    for (const cal of (d.bajantes ?? []) as PlanoBajante[]) {
      if (cal.tipo !== 'calentador') continue;
      const calId = cal.code || cal.id;
      const stubId = `AC-01-${calId}`;
      if (ramalIds.has(stubId)) continue;
      const fixtures =
        aparatosMap[`ac_${calId}_${planoId}`] || aparatosMap[`af_${calId}_${planoId}`];
      if (!fixtures || Object.keys(fixtures).length === 0) continue;
      const hydroEntry = hidroMap[`ac_${calId}_${planoId}`] || hidroMap[`af_${calId}_${planoId}`];
      const hydroAcc =
        hydroEntry &&
        (Object.keys(hydroEntry.accesorios ?? {}).length > 0 || (hydroEntry.Lh ?? 0) > 0)
          ? hydroEntry
          : undefined;
      ramales.push({
        id: stubId,
        net: 'ac',
        tipo: 'ramal',
        padre: null,
        pts: [],
        totalL: 0,
        label: stubId,
        ini: 'AF',
        fin: calId,
        piso: String(cal.pisoBase ?? cal.piso ?? 0),
        dz: '',
        uc: 0,
        labelX: 0,
        labelY: 0,
        labelAngle: 0,
        material: '',
        diametro: '',
        pendiente: 0,
        bloqueado: true,
        fixtures,
        hydroAcc,
      } as unknown as PlanoRamal);
    }
    const areas = (d.areas ?? []) as PlanoArea[];
    const dims = (d.dims ?? []) as PlanoDimension[];
    const textAnnots = (d.textAnnots ?? []) as PlanoTextAnnotation[];
    const guideLines = (d.guideLines ?? []) as PlanoGuideLine[];
    const crossFloorGhosts = (d.crossFloorGhosts ?? []) as CrossFloorGhost[];
    // Dedup por id|pisoBase (NO solo id): el id de bajante solo es único dentro de un piso.
    // Con dedup por id ganaba la proyección de otro piso y se subía a Supabase la geometría
    // del fantasma en vez de la del montante real.
    const bajantes = dedupPorClave(
      (d.bajantes ?? []) as PlanoBajante[],
      claveBajante,
      mergeBajanteDedup,
    );

    // Un solo payload jsonb → el RPC SECURITY DEFINER valida propiedad/estructura/caps y hace
    // upsert de cabecera + reemplazo de colecciones + rebuild de bajante_conexiones en una
    // transacción atómica (antes eran ~12 llamadas directas: fallos parciales dejaban estados
    // corruptos). recibe_de_ids/alimenta_ids viajan como arrays por bajante (el server los
    // resuelve contra los ids sustitutos; descarga_en_id ya va en el row de la bajante).
    const payload = {
      header: {
        proyecto_id: proyectoId,
        v: d.v ?? 6,
        scaleM: d.scaleM ?? 0.5,
        definedScaleM: d.definedScaleM ?? 0,
        activeNet: d.activeNet ?? 'af',
        zoom: d.zoom ?? 1,
        offX: d.offX ?? 0,
        offY: d.offY ?? 0,
        lineWidth: d.lineWidth ?? 1,
        ts: d.ts ? new Date(d.ts).toISOString() : new Date().toISOString(),
      },
      ramales: ramales.map((r) => ramalToRow(id, user.id, r)),
      bajantes: bajantes.map((b) => {
        // BOMBAS/BAJANTES también llevan sus UDs a la BD (claves net_<id>_<plano>) — antes
        // solo los ramales persistían fixtures y sus claves no se podían recuperar jamás
        // (orig. usuario: aparatos a 0 tras reentrar).
        const bkKey = `${(b as unknown as { net?: string }).net || ''}_${b.id}_${planoId}`;
        const bFix = aparatosMap[bkKey];
        const row = bajanteToRow(id, user.id, b);
        return {
          ...row,
          fixtures: bFix && Object.keys(bFix).length ? bFix : row.fixtures,
          recibe_de_ids: b.recibeDeIds ?? [],
          alimenta_ids: b.alimentaIds ?? [],
        };
      }),
      areas: areas.map((a) => areaToRow(id, user.id, a)),
      dimensiones: dims.map((x) => dimToRow(id, user.id, x)),
      anotaciones_texto: textAnnots.map((t) => textAnnotToRow(id, user.id, t)),
      lineas_guia: guideLines.map((g) => guideLineToRow(id, user.id, g)),
      fantasmas_entrepisos: crossFloorGhosts.map((g) => ghostToRow(id, user.id, g)),
    };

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
    if (!localGanaABdPorTs(borrador?.ts, d.ts)) {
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
      .then(({ data: { user } }) => user || null)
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

/** Limpia la cola en memoria `trazosSaveQueue` para aislar pruebas unitarias (bajo LWW — ultima escritura gana — no se guarda reloj de versión en cliente). */
export function resetConcurrenciaParaTest(): void {
  // Un pendiente huérfano dejaría promesas sin resolver: se cierran antes de vaciar.
  for (const pendiente of trazosPendientes.values()) pendiente.resolver(false);
  trazosPendientes.clear();
  trazosSaveQueue.clear();
}

/** Añade un enlace a una lista sin repetirlo (recibeDeIds / alimentaIds). */
function agregaEnlace(lista: string[], id: string): void {
  if (id && !lista.includes(id)) lista.push(id);
}

/**
 * Carga el documento completo de un plano desde la BD (Base de Datos) vía RPC (llamada a procedimiento remoto de Supabase) `get_plano_data`;
 * devuelve `null` si no hay sesión, cambió el proyecto/sesión en vuelo o falló la consulta (no lanza).
 * Fusiona en localStorage los aparatos y accesorios hidro/gas (UC — Unidades de Consumo / UD — Unidades de Desague) y dispara `EV_STORAGE`, `emitSanSync` y `emitHidroSync`.
 * Ej: `loadTrazosFromDB('501')` → `{ v: 6, ts, ramales, bajantes, ... }` o `null`.
 */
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
