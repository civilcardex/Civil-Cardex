/**
 * Carga y guardado remoto del estado de CM (CivilManager) por RPC de Supabase, con el protocolo
 * de parche por ID (`cm_patch_state` → `cm_save_project_state_patch` → `cm_save_project_state`).
 * Ej: editar 1 insumo y 1 presupuesto → `cm_patch_state` con `{ insumos: {...}, presupuestos: {...} }`.
 */
import { supabase } from '../../../lib/supabase';
import { assertWorkspaceWriteAccess } from '../../../lib/subscriptions/writeAccess.ts';
import { captureCmScope, type CmStorageScope } from './session.ts';
import { configForCountry, limpiarFilas, migrateState } from './serialize.ts';
import { readCmSnapshot } from '../dto.ts';
import type { CivilManagerState } from '../types.ts';
import {
  CLAVES_CM,
  CLAVES_POR_ID,
  aplicarPatchLocal,
  cmPatchDeColeccion,
  type CmPatchColeccion,
  type CmPresupuestosPatch,
} from './collectionChanges.ts';
import { baseConfirmadaDe, fijarBaseCm } from './confirmedBase.ts';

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
export function payloadCmDeEstado(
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

/** ¿El backend NO tiene la función RPC (llamada a procedimiento remoto de Supabase) `nombre`?
 *  Solo ausencia CONFIRMADA de esa función: `42883` (undefined_function) o `PGRST202`
 *  (fuera del schema cache) cuyo mensaje la identifica explícitamente. Un `42883` de un
 *  helper interno dentro de una RPC existente NO cae aquí (dispara el mismo código, pero
 *  caer al guardado completo borraría filas que otro editor guardó: la RPC completa
 *  elimina las filas ausentes de la lista enviada). `42P01`/`PGRST205` son tabla/relación
 *  ausente, no función: tampoco caen aquí. Permisos, red y errores ambiguos tampoco: se
 *  propagan y el borrador pendiente se conserva. */
function esRpcAusente(error: { message?: string; code?: string }, nombre: string): boolean {
  const msg = error.message ?? '';
  return (
    (error.code === '42883' || error.code === 'PGRST202') &&
    /function|routine/i.test(msg) &&
    new RegExp(`public\\.${nombre}\\b`).test(msg)
  );
}

/** Disponibilidad en esta pestaña del RPC `cm_save_project_state_patch`: `null` = sin probar, `false` = backend sin migración de parche (usa el RPC completo). */
let patchDisponible: boolean | null = null;

/** Disponibilidad en esta pestaña de `cm_patch_state` (parche por ID de las 8 colecciones):
 *  `null` = sin probar, `false` = backend anterior (cae al protocolo completo + presupuestos). */
let patchColeccionesDisponible: boolean | null = null;

/**
 * Sube el delta del proyecto en CM (CivilManager) bajo política vigente LWW (ultima escritura gana, decisión de producto 2026-12):
 * con `cm_patch_state` disponible, cada colección tocada viaja por REGISTRO (`upserts` + `deleteIds` calculados contra la base confirmada) y el server reconstruye la lista vigente bajo su lock; `config`/`config_listas`/`categorias_apu` viajan completos en `p_state`.
 * Si el backend no tiene la RPC cae al protocolo anterior: colecciones completas (`cm_save_project_state`) y presupuestos por ID (`cm_save_project_state_patch`); NUNCA se manda reloj (`p_updated_at`), así un guardado concurrente no se rechaza.
 * Ante cualquier error (red, permisos o cambio de proyecto) lanza `Error` y el consumidor conserva el borrador pendiente en IDB (IndexedDB).
 * Ej: editar 1 insumo y 1 presupuesto → `cm_patch_state` con `{insumos:{upserts:[…]}, presupuestos:{upserts:[…]}}` y devuelve `['insumos', 'presupuestos']`.
 */
export async function saveToSupabase(
  state: CivilManagerState,
  scope: CmStorageScope,
): Promise<string[]> {
  const { userId, proyectoId: proyectoUid } = scope;
  await verificarScopeActual(scope);
  const permiso = { modulo: 'manage', ...scope } as const;
  assertWorkspaceWriteAccess(permiso);
  const base = baseConfirmadaDe(scope) ?? null;
  const completo = payloadCmDeEstado(state, userId, proyectoUid);

  // Sin base confirmada: primer guardado, igual que siempre.
  if (!base) {
    const { error } = await supabase.rpc('cm_save_project_state', {
      p_proyecto_id: proyectoUid,
      p_state: completo,
    });
    if (error) throw new Error(`cm_save_project_state: ${error.message}`);
    fijarBaseCm(scope, state);
    return [...CLAVES_CM];
  }

  const baseFull = payloadCmDeEstado(base, userId, proyectoUid);
  const singletons: Record<string, unknown> = {};
  const porId: Record<string, CmPatchColeccion> = {};
  const enviadas: string[] = [];
  for (const k of CLAVES_CM) {
    if (JSON.stringify(completo[k]) === JSON.stringify(baseFull[k])) continue;
    if (CLAVES_POR_ID.has(k)) {
      const cambio = cmPatchDeColeccion(
        completo[k] as Record<string, unknown>[],
        baseFull[k] as Record<string, unknown>[],
      );
      if (!cambio.upserts.length && !cambio.deleteIds.length) continue;
      porId[k] = cambio;
    } else {
      singletons[k] = completo[k];
    }
    enviadas.push(k);
  }

  // Camino nuevo: parche por REGISTRO de todas las colecciones en UNA RPC.
  if (Object.keys(porId).length > 0 && patchColeccionesDisponible !== false) {
    const { error } = await supabase.rpc('cm_patch_state', {
      p_proyecto_id: proyectoUid,
      p_state: singletons,
      p_patch: porId,
    });
    if (!error) {
      patchColeccionesDisponible = true;
      // Aceptado: la base avanza con el parche, no con el estado local entero (así no
      // reintroduce lo que otro cliente borró ni pierde lo que otro añadió).
      const avanzada = { ...base } as unknown as Record<string, unknown>;
      for (const [k, p] of Object.entries(porId))
        avanzada[k] = aplicarPatchLocal(
          (base as unknown as Record<string, unknown>)[k] as Record<string, unknown>[],
          p,
        );
      for (const k of Object.keys(singletons)) avanzada[k] = completo[k];
      fijarBaseCm(scope, avanzada as unknown as CivilManagerState);
      return enviadas;
    }
    if (!esRpcAusente(error, 'cm_patch_state')) throw new Error(`cm_patch_state: ${error.message}`);
    patchColeccionesDisponible = false;
  }

  // ── Respaldo para backends sin cm_patch_state: protocolo anterior ──
  const p_state: Record<string, unknown> = { ...singletons };
  for (const k of Object.keys(porId)) p_state[k] = completo[k];
  let patch: CmPresupuestosPatch | null = null;
  if (porId.presupuestos && patchDisponible !== false) {
    patch = porId.presupuestos;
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
      if (!esRpcAusente(patchError, 'cm_save_project_state_patch'))
        throw new Error(`cm_save_project_state_patch: ${patchError.message}`);
      patchDisponible = false;
      patch = null;
    } else {
      patchDisponible = true;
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
  const previa = baseConfirmadaDe(scope);
  if (previa) {
    const avanzada = { ...previa } as unknown as Record<string, unknown>;
    for (const k of enviadas) avanzada[k] = completo[k];
    if (patch) {
      // Confirmación por ID: la base recuerda los upserts y olvida los borrados enviados.
      avanzada.presupuestos = aplicarPatchLocal(
        (previa as unknown as Record<string, unknown>).presupuestos as Record<string, unknown>[],
        patch,
      );
    }
    fijarBaseCm(scope, avanzada as unknown as CivilManagerState);
  } else {
    fijarBaseCm(scope, state);
  }
  return enviadas;
}
