import { supabase } from '../../../lib/supabase';
import { assertWorkspaceWriteAccess } from '../../../lib/subscriptions/writeAccess.ts';
import { captureCmScope, type CmStorageScope, cmScopeKey } from './session.ts';
import { configForCountry, limpiarFilas, migrateState } from './serialize.ts';
import { readCmSnapshot } from '../dto.ts';
import type { CivilManagerState } from '../types.ts';

/**
 * Lee el estado visible del proyecto en CM (CivilManager) vía RPC (llamada a procedimiento remoto de Supabase) `cm_get_data`.
 * Devuelve `null` si el proyecto no existe o no hay permiso; lanza `Error` si falla la red o el servidor.
 * `version` conserva `activo.updated_at` como texto opaco exacto de PostgreSQL (con microsegundos; nunca pasar por `Date`).
 * Ej: `loadFromSupabase(scope)` → `{ state, version: '2026-01-02T10:00:00.000001+00' }`.
 */
export async function loadFromSupabase(scope: CmStorageScope) {
  const { data, error } = await supabase.rpc('cm_get_data', { p_proyecto_id: scope.proyectoId });
  if (error) throw new Error(error.message);
  if (data === null) return null;
  const snap = readCmSnapshot(data);
  const activo = snap.proyectos?.find((p) => p.id === scope.proyectoId);
  if (!activo?.updated_at) return null;
  const pais = activo.pais_codigo;
  const economia = snap.config?.config;
  const raw: Partial<CivilManagerState> = {
    factoresPrestaciones: snap.factores,
    cargos: snap.cargos,
    cuadrillas: snap.cuadrillas,
    equipos: snap.equipos,
    insumos: snap.insumos,
    apus: snap.apus,
    presupuestos: snap.presupuestos,
    proveedores: snap.proveedores,
    // cm_get_data devuelve snap.config = {config, config_listas, categorias_apu} (wrapper) —
    // antes se asignaba el wrapper entero a ambas claves y categorias_apu no se extraía:
    // migrateState caía en defaults y se perdían país/salario/listas al cargar de Supabase.
    config:
      economia && Object.keys(economia).length > 0
        ? economia
        : pais
          ? configForCountry(pais, snap.config?.config_listas?.perfiles_pais)
          : undefined,
    economiaRevision: activo.economia_revision ?? false,
    config_listas: snap.config?.config_listas,
    categorias_apu: snap.config?.categorias_apu,
  };
  return { state: migrateState(raw), version: activo.updated_at };
}

/** Arma el payload jsonb que esperan los RPC (llamadas a procedimiento remoto de Supabase) `cm_save_project_state` y `cm_save_project_state_patch`: filas saneadas, cuadrillas con integrantes anidados y configuración. */
function payloadCmDeEstado(
  state: CivilManagerState,
  userId: string,
  proyectoUid: string,
): Record<string, unknown> {
  return {
    factoresPrestaciones: limpiarFilas(
      'cm_factores_prestacionales',
      state.factoresPrestaciones,
      userId,
      proyectoUid,
    ),
    cargos: limpiarFilas('cm_cargos', state.cargos, userId, proyectoUid),
    proveedores: limpiarFilas('cm_proveedores', state.proveedores, userId, proyectoUid),
    // Cuadrillas CON integrantes anidados: el RPC separa (upsert de cuadrilla sin
    // integrantes + insert de integrantes con el filtro y el redondeo del legado).
    cuadrillas: state.cuadrillas.map((q) => ({
      id: q.id,
      codigo: q.codigo,
      descripcion: q.descripcion,
      integrantes: q.integrantes
        .filter((it) => it.cargo_id)
        .map((it) => ({
          id: it.id,
          cargo_id: it.cargo_id,
          // cantidad numeric(6,2) (migración cm_doctrina_fixes): la UI acepta decimales
          // (1.5 integrantes = plaza y media). NaN → 0; el decimal viaja tal cual.
          cantidad: Math.max(0, Number(it.cantidad) || 0),
        })),
    })),
    equipos: limpiarFilas('cm_equipos', state.equipos, userId, proyectoUid),
    insumos: limpiarFilas('cm_insumos', state.insumos, userId, proyectoUid),
    apus: limpiarFilas('cm_apus', state.apus, userId, proyectoUid),
    presupuestos: limpiarFilas('cm_presupuestos', state.presupuestos, userId, proyectoUid),
    config: state.config,
    config_listas: state.config_listas,
    categorias_apu: state.categorias_apu,
  };
}

/** Aborta con `Error` si la pestaña cambió de cuenta o proyecto antes de subir, evitando mezclar proyectos y preservando el borrador local en IDB (IndexedDB). */
async function verificarScopeActual(scope: CmStorageScope): Promise<void> {
  const { userId, proyectoId: proyectoUid } = scope;
  const actual = await captureCmScope();
  if (actual?.userId !== userId || actual.proyectoId !== proyectoUid) {
    throw new Error('Cambió la cuenta o el proyecto. El borrador sigue en este dispositivo.');
  }
}

/**
 * Las 11 claves de colección y preferencias de CM (CivilManager) que delimitan tanto el delta parcial de guardado
 * como el alcance de un borrador local: omitir una clave preserva sus filas remotas, mandarla como `[]` las borra.
 * Ej: editar solo precios de insumos produce alcance `['insumos']` y deja las otras 10 claves intactas en el servidor.
 */
export const CLAVES_CM = [
  'factoresPrestaciones',
  'cargos',
  'proveedores',
  'cuadrillas',
  'equipos',
  'insumos',
  'apus',
  'presupuestos',
  'config',
  'config_listas',
  'categorias_apu',
] as const;

/**
 * Parche incremental de presupuestos por ID: altas/ediciones completas en `upserts` y borrados explícitos en `deleteIds`.
 * Evita reenviar los 20 presupuestos del proyecto al editar una celda de un presupuesto de 1.000 ítems.
 */
export interface CmPresupuestosPatch {
  upserts: Record<string, unknown>[];
  deleteIds: string[];
}

/**
 * Calcula qué presupuestos cambiaron o se eliminaron contra la base confirmada, comparando por ID (nunca por posición).
 * Reordenar no genera envíos; sin base confirmada (`null`) devuelve toda la lista en `upserts`.
 * Ej: editar `P7` y eliminar `P0` en 20 presupuestos → `{ upserts: [P7], deleteIds: ['P0'] }`.
 * @param actuales filas actuales de `presupuestos` (saneadas o crudas según el llamador).
 * @param base filas confirmadas en el servidor, o `null` si aún no hay base.
 * @returns parche con filas modificadas/nuevas y los IDs eliminados.
 */
export function cmPatchDePresupuestos(
  actuales: Record<string, unknown>[],
  base: Record<string, unknown>[] | null,
): CmPresupuestosPatch {
  if (!base) return { upserts: actuales, deleteIds: [] };
  const porId = new Map(base.map((p) => [String(p.id), p]));
  const idsActuales = new Set(actuales.map((p) => String(p.id)));
  return {
    upserts: actuales.filter((p) => {
      const previo = porId.get(String(p.id));
      return !previo || JSON.stringify(previo) !== JSON.stringify(p);
    }),
    deleteIds: base.filter((p) => !idsActuales.has(String(p.id))).map((p) => String(p.id)),
  };
}

/**
 * Calcula los IDs de presupuestos editados y eliminados frente a la base confirmada para guardar el alcance fino en IDB (IndexedDB).
 * Sin base confirmada pero con alcance recuperado (borrador abierto sin red tras reiniciar la
 * pestaña: la base en memoria se perdió): conserva los IDs de ese alcance y les suma lo que
 * cambió desde el estado recuperado, sin volver a las listas vacías — un guardado posterior de
 * otra colección (p. ej. `config`) ya no los descarta. Un alcance recuperado con
 * `presupuestos: null` (borrador de solo colecciones) se trata como listas vacías: igual se
 * compara contra `rec.base` (el estado del borrador) para no perder presupuestos editados
 * después de recuperar. Sin base ni alcance devuelve listas vacías (el borrador es completo).
 * Ej: borrar `P0` → `{ editados: [], eliminados: ['P0'] }`.
 */
export function cmPresupuestosPendientesDe(
  scope: CmStorageScope,
  state: CivilManagerState,
): { editados: string[]; eliminados: string[] } {
  const key = cmScopeKey(scope);
  const base = key ? basesConfirmadas.get(key) : undefined;
  if (!base) {
    const rec = key ? alcanceRecuperadoDe(scope) : null;
    if (!rec) return { editados: [], eliminados: [] };
    // H-4: presupuestos:null (solo colecciones) cuenta como vacío, pero igual se compara
    // contra rec.base: lo editado DESPUÉS de recuperar se registra en vez de perderse.
    const previo = rec.presupuestos ?? { editados: [], eliminados: [] };
    const patch = cmPatchDePresupuestos(
      (state as unknown as Record<string, unknown>).presupuestos as Record<string, unknown>[],
      (rec.base as unknown as Record<string, unknown>).presupuestos as Record<string, unknown>[],
    );
    return {
      editados: [...new Set([...previo.editados, ...patch.upserts.map((p) => String(p.id))])],
      eliminados: [...new Set([...previo.eliminados, ...patch.deleteIds])],
    };
  }
  const patch = cmPatchDePresupuestos(
    (state as unknown as Record<string, unknown>).presupuestos as Record<string, unknown>[],
    (base as unknown as Record<string, unknown>).presupuestos as Record<string, unknown>[],
  );
  return {
    editados: patch.upserts.map((p) => String(p.id)),
    eliminados: patch.deleteIds,
  };
}

/**
 * Superpone un borrador con alcance por ID sobre los presupuestos remotos: aplica solo `editados`, oculta `eliminados`
 * y conserva presupuestos que otro cliente guardó fuera del alcance.
 * Ej: remoto `[P0, P1, P2]` + alcance `{ editados: ['P2'], eliminados: ['P0'] }` → `[P1, P2(borrador)]`.
 * @param base estado confirmado recién leído del servidor.
 * @param draft estado recuperado del borrador local en IDB (IndexedDB).
 * @param alcance IDs editados y eliminados en este dispositivo.
 * @returns estado mezclado sin perder presupuestos ajenos ni revivir borrados.
 */
export function superponerPresupuestos(
  base: CivilManagerState,
  draft: CivilManagerState,
  alcance: { editados: string[]; eliminados: string[] },
): CivilManagerState {
  const eliminados = new Set(alcance.eliminados);
  const editados = new Set(alcance.editados);
  const baseRows = (base.presupuestos as unknown as Record<string, unknown>[]).filter(
    (p) => !eliminados.has(String(p.id)) && !editados.has(String(p.id)),
  );
  const actualizados = (draft.presupuestos as unknown as Record<string, unknown>[]).filter((p) =>
    editados.has(String(p.id)),
  );
  return {
    ...base,
    presupuestos: [...baseRows, ...actualizados] as unknown as CivilManagerState['presupuestos'],
  };
}

/** Detecta códigos de PostgREST/PostgreSQL (`42P01`, `PGRST205`, `PGRST202`) que indican que la función RPC (llamada a procedimiento remoto de Supabase) no existe en el backend; nunca cubre fallos de permisos ni red. */
function esRpcAusente(error: { message?: string; code?: string }): boolean {
  const msg = error.message ?? '';
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    error.code === 'PGRST202' ||
    /could not find the (function|routine)|function .* does not exist/i.test(msg)
  );
}

/** Disponibilidad en esta pestaña del RPC (llamada a procedimiento remoto de Supabase) `cm_save_project_state_patch`: `null` = sin probar, `false` = backend sin migración de parche (usa el RPC completo). */
let patchDisponible: boolean | null = null;

/**
 * Superpone sobre la base remota únicamente las colecciones dentro del alcance del borrador recuperado,
 * preservando lo que otro cliente guardó fuera de ese alcance.
 * Ej: borrador con `claves = ['insumos']` + remoto con `equipos` nuevos → `insumos` del borrador y `equipos` del remoto.
 * @param base estado confirmado leído del servidor.
 * @param draft borrador pendiente leído de IDB (IndexedDB).
 * @param claves subconjunto de `CLAVES_CM` editadas por el borrador.
 * @returns estado combinado con la base remota intacta fuera de `claves`.
 */
export function superponerColecciones(
  base: CivilManagerState,
  draft: CivilManagerState,
  claves: string[],
): CivilManagerState {
  const out = { ...base } as Record<string, unknown>;
  const record = draft as unknown as Record<string, unknown>;
  for (const k of claves) if (k in record) out[k] = record[k];
  return out as unknown as CivilManagerState;
}

/** Base confirmada por cuenta+proyecto: refleja lo último aceptado por Supabase para calcular deltas parciales y solo avanza con las colecciones enviadas. */
const basesConfirmadas = new Map<string, CivilManagerState>();

/** Alcance de un borrador recuperado SIN lectura remota válida: claves de colección editadas
 *  y, si aplica, el alcance fino de presupuestos por ID. */
interface AlcanceRecuperado {
  claves: string[];
  presupuestos: { editados: string[]; eliminados: string[] } | null;
  /** Estado del borrador al recuperarlo: lo editado DESPUÉS se suma al alcance al conciliar. */
  base: CivilManagerState;
}
const alcanceRecuperado = new Map<string, AlcanceRecuperado>();

/** Registra el alcance de un borrador recuperado sin base remota (claves null = legado sin
 *  alcance). El próximo guardado relee el servidor y superpone ese alcance MÁS lo que cambió
 *  desde `base` (el estado recuperado). */
export function marcarBorradorSinBase(
  scope: CmStorageScope,
  base: CivilManagerState,
  claves: string[] | null,
  presupuestos: AlcanceRecuperado['presupuestos'] = null,
): void {
  const key = cmScopeKey(scope);
  if (!key) return;
  alcanceRecuperado.set(key, { claves: claves ?? [], presupuestos, base: structuredClone(base) });
}

/** Alcance marcado para `scope` (null si no hay borrador recuperado sin remoto). */
export function alcanceRecuperadoDe(scope: CmStorageScope): AlcanceRecuperado | null {
  const key = cmScopeKey(scope);
  return key ? (alcanceRecuperado.get(key) ?? null) : null;
}

/** Limpia la marca una vez conciliado el borrador con el servidor. */
export function limpiarAlcanceRecuperado(scope: CmStorageScope): void {
  const key = cmScopeKey(scope);
  if (key) alcanceRecuperado.delete(key);
}

/** Registra o limpia (`null`) la base confirmada de CM (CivilManager) tras cargar del servidor; con `null`, el próximo guardado envía las 11 colecciones de `CLAVES_CM`. Ej: `fijarBaseCm(scope, remote.state)`. */
export function fijarBaseCm(scope: CmStorageScope, state: CivilManagerState | null): void {
  const key = cmScopeKey(scope);
  if (!key) return;
  if (state) basesConfirmadas.set(key, state);
  else basesConfirmadas.delete(key);
}

/** Libera la copia confirmada al cerrar el proyecto (dejar de verlo): borra solo la base en
 *  memoria, nunca los borradores pendientes ni el alcance recuperado — al reabrir se recargan
 *  del servidor. Ej: desmontar el workspace llama `liberarBaseCm(scope)` y la próxima carga
 *  vuelve a fijar la base con `fijarBaseCm`. */
export function liberarBaseCm(scope: CmStorageScope): void {
  const key = cmScopeKey(scope);
  if (key) basesConfirmadas.delete(key);
}

/**
 * Devuelve qué claves de `CLAVES_CM` difieren todavía de la base confirmada para guardar el alcance del borrador en IDB (IndexedDB).
 * Sin base pero con alcance recuperado conserva ese alcance y suma solo lo que cambió contra la base recuperada; sin ambas devuelve todas las claves. Tras un guardado aceptado sin cambios nuevos devuelve `[]`. Ej: editar salario base → `['config']`.
 */
export function cmPendientesDe(scope: CmStorageScope, state: CivilManagerState): string[] {
  const key = cmScopeKey(scope);
  const base = key ? basesConfirmadas.get(key) : undefined;
  if (!base) {
    // Recarga offline (la base en memoria se perdió): el alcance recuperado —marcado desde
    // el `scope` del borrador en IDB al cargar sin remoto— es la única verdad de lo editado.
    // Se conserva y se le suma lo que cambió desde entonces; presupuestos por ID no se toca
    // aquí (su comparación contra la base recuperada vive en la conciliación del guardado).
    const rec = key ? alcanceRecuperadoDe(scope) : null;
    if (!rec || (rec.claves.length === 0 && !rec.presupuestos)) return [...CLAVES_CM];
    const claves = new Set(rec.claves);
    const actual = state as unknown as Record<string, unknown>;
    const recBase = rec.base as unknown as Record<string, unknown>;
    for (const k of CLAVES_CM) {
      if (k === 'presupuestos') continue;
      if (JSON.stringify(actual[k]) !== JSON.stringify(recBase[k])) claves.add(k);
    }
    return [...claves];
  }
  const full = payloadCmDeEstado(state, scope.userId, scope.proyectoId);
  const baseFull = payloadCmDeEstado(base, scope.userId, scope.proyectoId);
  return CLAVES_CM.filter((k) => {
    if (k !== 'presupuestos') return JSON.stringify(full[k]) !== JSON.stringify(baseFull[k]);
    // Reordenar no es pendiente: manda la comparación por ID que ya usa el guardado.
    const patch = cmPatchDePresupuestos(
      full.presupuestos as Record<string, unknown>[],
      baseFull.presupuestos as Record<string, unknown>[],
    );
    return patch.upserts.length > 0 || patch.deleteIds.length > 0;
  });
}

/**
 * Sube el delta del proyecto en CM (CivilManager) bajo política vigente LWW (ultima escritura gana, decisión de producto 2026-12):
 * invoca `cm_save_project_state` o `cm_save_project_state_patch` sin token de versión (`cm_save_state_versioned` existe en SQL con token textual opaco `updated_at`, sin llamadores en el cliente).
 * Omitir una colección preserva sus filas remotas y enviar `[]` las vacía; ante cualquier error (red, permisos o cambio de proyecto) lanza `Error` y el consumidor conserva el borrador pendiente en IDB (IndexedDB).
 * Ej: editar 1 insumo y 1 presupuesto → envía `insumos` en `p_state` + parche por ID en `p_presupuestos_patch` y devuelve `['insumos', 'presupuestos']`.
 */
export async function saveToSupabase(
  state: CivilManagerState,
  scope: CmStorageScope,
): Promise<string[]> {
  const { userId, proyectoId: proyectoUid } = scope;
  await verificarScopeActual(scope);
  const permiso = { modulo: 'manage', ...scope } as const;
  assertWorkspaceWriteAccess(permiso);
  const key = cmScopeKey(scope);
  const base = key ? (basesConfirmadas.get(key) ?? null) : null;
  const completo = payloadCmDeEstado(state, userId, proyectoUid);
  let p_state: Record<string, unknown> = completo;
  let enviadas: string[] = [...CLAVES_CM];
  let patch: CmPresupuestosPatch | null = null;
  if (base) {
    const baseFull = payloadCmDeEstado(base, userId, proyectoUid);
    p_state = {};
    enviadas = [];
    for (const k of CLAVES_CM)
      if (JSON.stringify(completo[k]) !== JSON.stringify(baseFull[k])) {
        p_state[k] = completo[k];
        enviadas.push(k);
      }
    if (enviadas.includes('presupuestos') && patchDisponible !== false) {
      patch = cmPatchDePresupuestos(
        completo.presupuestos as Record<string, unknown>[],
        baseFull.presupuestos as Record<string, unknown>[],
      );
      const sinPresupuestos = { ...p_state };
      delete sinPresupuestos.presupuestos;
      const { error: patchError } = await supabase.rpc('cm_save_project_state_patch', {
        p_proyecto_id: proyectoUid,
        p_state: sinPresupuestos,
        p_presupuestos_patch: patch,
      });
      if (patchError) {
        // SOLO ausencia de la RPC habilita el protocolo anterior. Un error de permisos,
        // cierre, transporte o confirmación ambigua conserva el borrador y se propaga:
        // NUNCA se reinterpreta un parche fallido como lista completa.
        if (!esRpcAusente(patchError))
          throw new Error(`cm_save_project_state_patch: ${patchError.message}`);
        patchDisponible = false;
        patch = null;
      } else {
        patchDisponible = true;
      }
    }
  }
  if (!patch) {
    assertWorkspaceWriteAccess(permiso);
    const { error } = await supabase.rpc('cm_save_project_state', {
      p_proyecto_id: proyectoUid,
      p_state,
    });
    if (error) throw new Error(`cm_save_project_state: ${error.message}`);
  }
  // Aceptado: la base avanza SOLO con lo enviado (las colecciones omitidas conservan la suya).
  const previa = key ? basesConfirmadas.get(key) : undefined;
  if (key && previa) {
    const avanzada = { ...previa } as Record<string, unknown>;
    for (const k of enviadas) avanzada[k] = completo[k];
    if (patch) {
      // Confirmación por ID: la base recuerda los upserts y olvida los borrados enviados.
      const actuales = [...((previa.presupuestos ?? []) as unknown as Record<string, unknown>[])];
      const porId = new Map(actuales.map((p) => [String(p.id), p]));
      const idsPrevios = new Set(actuales.map((p) => String(p.id)));
      for (const u of patch.upserts) porId.set(String(u.id), u);
      const borrados = new Set(patch.deleteIds);
      avanzada.presupuestos = [
        ...actuales
          .filter((p) => !borrados.has(String(p.id)))
          .map((p) => porId.get(String(p.id)) ?? p),
        ...patch.upserts.filter((u) => !idsPrevios.has(String(u.id))),
      ];
    }
    basesConfirmadas.set(key, avanzada as unknown as CivilManagerState);
  } else if (key) {
    basesConfirmadas.set(key, state);
  }
  return enviadas;
}
