import { claveBajante, dedupPorClave } from '../../utils/bajanteLocal.ts';
import { enrichCrossFloorGhosts } from '../../utils/crossFloorGhosts.ts';
import { sanearCanalLegacy, sanearEsCanalIdFaltante } from './channelAssociation';
import { cmToPlanePx } from './planoCoords.ts';
import { normalizarTipoNodo } from './nodeTypes.ts';
import type { CrossFloorGhost } from '../shared/crossFloorGhostTypes.ts';
import type { PlanoWorkData } from './PlanoPersistence.ts';

/** Deja un elemento por id —gana la última copia, fusionable con merge— para que duplicados no rompan el guardado por RPC (llamada a procedimiento remoto de Supabase).
 * Ej: dedupPorId([{id:'R1',x:1},{id:'R1',x:2}]) → [{id:'R1',x:2}].
 * @param lista a limpiar; @param merge combina la copia nueva con la previa al chocar; @returns lista sin ids repetidos (sin id: se conservan todos). */
export function dedupPorId<T>(lista: T[], merge?: (base: T, previa: T) => T): T[] {
  const pos = new Map<string, number>();
  const out: T[] = [];
  for (const el of lista) {
    const id = ((el as { id?: string } | null)?.id || '') + '';
    const i = id ? pos.get(id) : undefined;
    if (i !== undefined) out[i] = merge ? merge(el, out[i]) : el;
    else {
      if (id) pos.set(id, out.length);
      out.push(el);
    }
  }
  return out;
}

// Campos de asociación entre pisos que SOBREVIVEN al dedup: updateElementById muta la PRIMERA
// copia del array; con el dedup keep-last, el libro (ucAplicado) escrito en la copia 1 se
// descartaba al serializar y el autosave pisaba la caché buena (orig. usuario: herencia a 0
// al reentrar con datos legacy duplicados). desplazamientos/ghostData = el ANILLO del fantasma
// (mismo destino si la copia que sobrevive no lo trae — incidente 2026-09-25).
const CAMPOS_ASOC = [
  'ucAplicado',
  'ucAplicadoHidro',
  'origenId',
  'descargaEnId',
  'bombaEnId',
  'recibeDeIds',
  'alimentaIds',
  'asocManual',
  'desplazamientos',
  'ghostData',
  // El tipo (ej: 'gabinete' RCI) sobrevive aunque la copia que gane el dedup no lo trajera —
  // perderlo desmantelaba el gabinete (salía del extractor de RCI que filtra por tipo).
  'tipo',
] as const;

/** Solo desplazamientos/ghostData vacíos cuentan como "no puesto" y se rescatan de la copia previa; recibeDeIds (ramales que llegan) vacío es borrado real y no se rescata.
 * Ej: base con desplazamientos={} y previa con anillo → gana el anillo previo; base con recibeDeIds=[] → queda []. */
const CAMPOS_OBJETO_VACIO = new Set(['desplazamientos', 'ghostData']);

/** Junta dos copias de un bajante mandando la nueva, pero rescata de la previa los campos de asociación perdidos, para que un enlace no se borre solo al deduplicar.
 * Ej: mergeBajanteDedup({id:'B1',recibeDeIds:null},{id:'B1',recibeDeIds:['R1']}) → copia nueva con recibeDeIds ['R1']. */
export function mergeBajanteDedup<T>(base: T, previa: T): T {
  const b = base as Record<string, unknown>;
  const p = previa as Record<string, unknown> | null;
  if (!p || typeof p !== 'object') return base;
  let merged: Record<string, unknown> | null = null;
  for (const k of CAMPOS_ASOC) {
    const vacio =
      CAMPOS_OBJETO_VACIO.has(k) &&
      b[k] != null &&
      typeof b[k] === 'object' &&
      Object.keys(b[k] as object).length === 0;
    if ((b[k] == null || vacio) && p[k] != null) {
      if (!merged) merged = { ...b };
      merged[k] = p[k];
    }
  }
  return (merged as T) || base;
}

/** Prepara un plano guardado para re-editarlo sin tocar el motor: deduplica, rescata campos de asociación entre pisos y sana códigos/tipos legados, para enlazar ramales sobre ids únicos.
 * Ej: ramales duplicados id 'R1' y bajante {tipo:'canal',code:'CALL1-P1'} → un solo 'R1' y code 'CNL1-P1'. */
export function prepararDatosPlano(d: PlanoWorkData) {
  const ramales = dedupPorId(d.ramales || []);
  const dims = dedupPorId(d.dims || []);
  const textAnnots = dedupPorId(d.textAnnots || []);
  // Migración: los canales recolectores usaban el prefijo de código CALL{n}-P{n}, reservado
  // ahora para las cajas de aguas lluvias (tipo caja_ll). Canales → CNL{n}-P{n}.
  // Sanado legacy (ítems 4-5 usuario): sin `angulo`, base=Y/longitud=X eje-alineado →
  // base-corta + angulo (0/±90/180) con el mismo rectángulo mundo. Idempotente.
  const pxPerCm = cmToPlanePx(d.scaleM || 0.5, 1);
  /* H-13: el dedup va PRIMERO sobre los bajantes CRUDOS (mergeBajanteDedup rescata `tipo`
   * de la copia anterior cuando la que gana no lo trae); normalizar antes asignaba
   * 'bajante' a la copia ganadora y el merge ya nunca rescataba un 'gabinete' previo. */
  const bajantes = dedupPorClave(
    (d.bajantes || []) as { id?: string; pisoBase?: string }[],
    claveBajante,
    mergeBajanteDedup,
  ).map((b) => {
    const bb = b as { tipo?: string; code?: string; id?: string };
    bb.tipo = normalizarTipoNodo(bb.tipo);
    if (bb.tipo === 'canal' && typeof bb.code === 'string' && bb.code.startsWith('CALL')) {
      bb.code = 'CNL' + bb.code.slice(4);
    }
    if (bb.tipo === 'canal') {
      try {
        sanearCanalLegacy(
          pxPerCm,
          bb as { x: number; y: number; longitud?: number; base?: number; angulo?: number },
        );
      } catch {
        // Un canal corrupto no tumba la carga del piso — queda como venga.
      }
    }
    return b;
  });
  // Ramales DE canal sin marca (docs pre-migración es_canal_id): re-derivar por geometría
  // con los canales ya sanados (ítem 2 usuario) — nunca pisa marcas existentes.
  try {
    sanearEsCanalIdFaltante(
      pxPerCm,
      ramales as Array<{
        id?: string;
        net?: string;
        tipo?: string;
        pts?: number[][];
        esCanalId?: string | null;
      }>,
      bajantes as Array<{
        id?: string;
        x?: number;
        y?: number;
        longitud?: number;
        base?: number;
        angulo?: number;
      }>,
    );
  } catch {
    // Mejor sin marca que sin piso.
  }
  const areas = dedupPorId(d.areas || []);
  const crossFloorGhosts = d.crossFloorGhosts?.length
    ? enrichCrossFloorGhosts(d.crossFloorGhosts as unknown as CrossFloorGhost[])
    : [];
  const guideLines = dedupPorId(d.guideLines || []);
  return {
    ramales,
    dims,
    textAnnots,
    bajantes,
    areas,
    nptLevels: d.nptLevels || [],
    crossFloorGhosts,
    guideLines,
  };
}
