/**
 * Preparación del PAYLOAD de guardado de un piso (M-04, auditoría 2026-12-11): adjunta a
 * cada ramal los conteos que solo viven en localStorage (aparatos, hidro, gas), crea el
 * stub sintético del calentador, deduplica por id y arma el header. Extraída de
 * doSaveTrazosToDB para probarla sin sesión, cola ni Supabase.
 * Ej: prepararPayloadPlano('101', doc, proyecto, usuario, { aparatosMap }).payload.ramales[0].fixtures
 */
import type { PlanoWorkData } from '../../lib/PlanoEngine/PlanoPersistence.ts';
import { dedupPorId, mergeBajanteDedup } from '../../lib/PlanoEngine/PlanoPersistence.ts';
import { claveBajante, dedupPorClave } from '../../utils/bajanteLocal.ts';
import {
  APARATOS_BY_TRAMO_KEY,
  GAS_ACC_KEY,
  HYDRO_DATA_STORAGE_KEY,
} from '../../constants/storage-keys.ts';
import { loadFromStorage } from './localStorage.ts';
import { countKey } from '../../utils/keys.ts';
import type {
  PlanoRamal,
  PlanoBajante,
  PlanoArea,
  PlanoDimension,
  PlanoTextAnnotation,
  PlanoGuideLine,
} from '../../lib/PlanoEngine/PlanoState.ts';
import type { CrossFloorGhost } from '../../lib/shared/crossFloorGhostTypes.ts';
import {
  ramalToRow,
  bajanteToRow,
  areaToRow,
  dimToRow,
  textAnnotToRow,
  guideLineToRow,
  ghostToRow,
} from './planRowMappers.ts';

/** Mapas de conteos por clave compuesta `${net}_${ramalId}_${planoId}`. Ausentes = se leen
 *  de localStorage (los inyecta la prueba para no depender de la sesión). */
export interface MapasConteos {
  aparatosMap?: Record<string, Record<string, number>>;
  hidroMap?: Record<string, { accesorios: Record<string, number>; Lh: number }>;
  gasMap?: Record<string, Record<string, number>>;
}

/** Arma el payload jsonb de save_plano_data para un piso: header + colecciones mapeadas a
 *  filas. Devuelve también el `ts` del documento (la cola decide con él quién gana al
 *  limpiar el borrador). Ej: `prepararPayloadPlano('101', doc, proyecto, usuario)`.
 * @param planoId - Id numérico del plano (ya validado por el llamador).
 * @param data - Documento del piso (PlanoWorkData).
 * @param proyectoId - Proyecto activo.
 * @param userId - Usuario autenticado (sella las filas).
 * @param mapas - Conteos a inyectar; por defecto se leen de localStorage.
 * @returns Payload listo para el RPC y el `ts` del documento.
 */
export function prepararPayloadPlano(
  planoId: string,
  data: unknown,
  proyectoId: string,
  userId: string,
  mapas: MapasConteos = {},
) {
  const id = Number(planoId);
  const d = (data ?? {}) as Partial<PlanoWorkData>;
  const aparatosMap =
    mapas.aparatosMap ??
    loadFromStorage<Record<string, Record<string, number>>>(APARATOS_BY_TRAMO_KEY, {});
  const hidroMap =
    mapas.hidroMap ??
    loadFromStorage<Record<string, { accesorios: Record<string, number>; Lh: number }>>(
      HYDRO_DATA_STORAGE_KEY,
      {},
    );
  const gasMap =
    mapas.gasMap ?? loadFromStorage<Record<string, Record<string, number>>>(GAS_ACC_KEY, {});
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
    const fixtures = aparatosMap[`ac_${calId}_${planoId}`] || aparatosMap[`af_${calId}_${planoId}`];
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
    ramales: ramales.map((r) => ramalToRow(id, userId, r)),
    bajantes: bajantes.map((b) => {
      // BOMBAS/BAJANTES también llevan sus UDs a la BD (claves net_<id>_<plano>) — antes
      // solo los ramales persistían fixtures y sus claves no se podían recuperar jamás
      // (orig. usuario: aparatos a 0 tras reentrar).
      const bkKey = `${(b as unknown as { net?: string }).net || ''}_${b.id}_${planoId}`;
      const bFix = aparatosMap[bkKey];
      const row = bajanteToRow(id, userId, b);
      return {
        ...row,
        fixtures: bFix && Object.keys(bFix).length ? bFix : row.fixtures,
        recibe_de_ids: b.recibeDeIds ?? [],
        alimenta_ids: b.alimentaIds ?? [],
      };
    }),
    areas: areas.map((a) => areaToRow(id, userId, a)),
    dimensiones: dims.map((x) => dimToRow(id, userId, x)),
    anotaciones_texto: textAnnots.map((t) => textAnnotToRow(id, userId, t)),
    lineas_guia: guideLines.map((g) => guideLineToRow(id, userId, g)),
    fantasmas_entrepisos: crossFloorGhosts.map((g) => ghostToRow(id, userId, g)),
  };
  return { payload, ts: d.ts };
}
