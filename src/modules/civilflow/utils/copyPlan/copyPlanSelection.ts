/** Selección de copia entre láminas: datos del plano origen, redes y tipos ofrecidos, y qué se marca.
 *  Ej: origen con ramales af (Agua Fria) y bajantes san (Sanitaria) ofrece esas dos redes. */
import type { CopySourceSelection } from './types.ts';

/** Elemento crudo del plano origen (ramal, bajante, montante… tal como viene guardado). */
export interface SrcPlanElement {
  id: string;
  net: string;
  tipo: string;
  direccion?: string;
  isFantasma?: boolean;
  ghostData?: Record<string, unknown> | null;
  desplazamientos?: Record<string, unknown> | null;
  pisoBase?: string;
}

/** Datos guardados del plano origen que el panel consulta para ofrecer la copia. */
export interface SrcPlanData {
  ramales?: SrcPlanElement[];
  bajantes?: SrcPlanElement[];
  crossFloorGhosts?: unknown[];
}

/** Plano mínimo que la selección necesita: su id y su nivel (piso). */
export interface PlanConNivel {
  id: string | number;
  nivel?: number | null;
}

/** Convierte lo guardado (texto JSON o ya parseado) a datos del plano origen; sin datos devuelve null.
 *  Ej: parseSrcPlanData('{"ramales":[]}') -> { ramales: [] }. */
export function parseSrcPlanData(raw: unknown): SrcPlanData | null {
  if (!raw) return null;
  const d = typeof raw === 'string' ? JSON.parse(raw) : raw;
  return d as SrcPlanData;
}

/** Nivel (piso) del plano destino actual; sin destino o sin plano, undefined.
 *  Ej: nivelDePlano([{id: 2, nivel: 3}], 2) -> 3. */
export function nivelDePlano(
  plans: PlanConNivel[],
  targetId: string | number | undefined | null,
): number | null | undefined {
  if (!targetId) return undefined;
  const p = plans.find((pl) => String(pl.id) === String(targetId));
  return p ? p.nivel : undefined;
}

/** Planos de otros pisos (distinto plano y distinto nivel que el destino): candidatos a origen.
 *  Ej: dos planos en el nivel 1 y el destino en el nivel 1 -> ninguno es candidato. */
export function otrosPlanes<T extends PlanConNivel>(
  plans: T[],
  currentId: string | number | undefined | null,
  currentNivel: number | null | undefined,
): T[] {
  return plans.filter((p) => {
    if (p.nivel == null) return false;
    const isSame = String(p.id) === String(currentId);
    const sameFloor = currentNivel !== undefined && p.nivel === currentNivel;
    return !isSame && !sameFloor;
  });
}

/** ¿El origen tiene bajantes fantasma entre pisos copiables? Señal = la misma que genera los
 *  clones al copiar (renumber): bajante con `isFantasma`, o con desplazamiento fantasma
 *  (primer valor de `desplazamientos` con dx/dy ≠ 0). Ej: original con desplazamiento → true;
 *  original simple (aunque suba) → false. */
export function origenTieneFantasmas(d: SrcPlanData | null | undefined): boolean {
  if (!d) return false;
  return (d.bajantes || []).some((b) => {
    if (b.isFantasma === true) return true;
    const desp = b.desplazamientos ? Object.values(b.desplazamientos)[0] : undefined;
    const o = desp as { dx?: number; dy?: number } | undefined;
    return !!(o && (o.dx || o.dy));
  });
}

/** Redes visibles que el origen realmente tiene (ramales o bajantes): intersección en el orden visible.
 *  Ej: origen solo con af (Agua Fria) y redes visibles [af, san (Sanitaria)] -> [af]; las demás redes quedan fuera de copia. */
export function redesDisponibles<T extends { id: string }>(
  srcPlanData: SrcPlanData | null | undefined,
  visibleNets: T[],
): T[] {
  if (!srcPlanData) return [];
  const srcRams: SrcPlanElement[] = srcPlanData.ramales || [];
  const srcBajs: SrcPlanElement[] = srcPlanData.bajantes || [];
  const allNets = new Set<string>();
  for (const r of srcRams) allNets.add(r.net);
  for (const b of srcBajs) allNets.add(b.net);
  return visibleNets.filter((n) => allNets.has(n.id));
}

/** Tipos de una red en el origen; red_publica, contador y calentador presentes en bajantes se ofrecen siempre.
 *  Ej: bajante de tipo red_publica en san (Sanitaria) -> el conjunto incluye red_publica aunque consultes af (Agua Fria). */
export function tiposParaRed(
  srcPlanData: SrcPlanData | null | undefined,
  netId: string,
): Set<string> {
  if (!srcPlanData) return new Set<string>();
  const srcRams: SrcPlanElement[] = srcPlanData.ramales || [];
  const srcBajs: SrcPlanElement[] = srcPlanData.bajantes || [];
  const tipos = new Set<string>();
  for (const r of srcRams) {
    if (r.net === netId) tipos.add(r.tipo);
  }
  for (const b of srcBajs) {
    if (b.net === netId) tipos.add(b.tipo);
  }
  if (srcBajs.some((b) => b.tipo === 'red_publica')) tipos.add('red_publica');
  if (srcBajs.some((b) => b.tipo === 'contador')) tipos.add('contador');
  if (srcBajs.some((b) => b.tipo === 'calentador')) tipos.add('calentador');
  return tipos;
}

/** Marca o desmarca un tipo en una red, devolviendo el nuevo estado (el anterior no se toca).
 *  Ej: en af (Agua Fria), alternarTipo({}, 'af', 'ramal') -> { af: {'ramal'} }; repetir la llamada quita la marca. */
export function alternarTipo(
  prev: Record<string, Set<string>>,
  netId: string,
  tipoId: string,
): Record<string, Set<string>> {
  const next = { ...prev };
  const s = new Set(prev[netId] || []);
  if (s.has(tipoId)) s.delete(tipoId);
  else s.add(tipoId);
  if (s.size === 0) delete next[netId];
  else next[netId] = s;
  return next;
}

/** Marca todos los tipos de una red o limpia su marca, devolviendo el nuevo estado.
 *  Ej: en af (Agua Fria), fijarSeleccionRed({}, 'af', true, new Set(['ramal'])) -> { af: {'ramal'} }. */
export function fijarSeleccionRed(
  prev: Record<string, Set<string>>,
  netId: string,
  checked: boolean,
  tipos: ReadonlySet<string>,
): Record<string, Set<string>> {
  const next = { ...prev };
  if (checked) {
    next[netId] = new Set(tipos);
  } else {
    delete next[netId];
  }
  return next;
}

/** Marca por red lista para copiar: una entrada por red con sus tipos (copias nuevas).
 *  Ej: en af (Agua Fria), { af: {'ramal'} } -> [{ netId: 'af', tipos: {'ramal'} }]. */
export function seleccionesDeCopia(
  netSelections: Record<string, ReadonlySet<string>>,
): CopySourceSelection[] {
  return Object.entries(netSelections).map(([netId, tipos]) => ({
    netId,
    tipos: new Set(tipos),
  }));
}

/** ¿La selección pide el modal de fantasmas? Solo si incluye bajante o montante (el origen no decide).
 *  Ej: en af (Agua Fria), { af: {'ramal'} } -> false; en san (Sanitaria), { san: {'bajante'} } -> true. */
export function seleccionPideModalFantasmas(
  netSelections: Record<string, ReadonlySet<string>>,
): boolean {
  return Object.values(netSelections).some(
    (tipos) => tipos.has('bajante') || tipos.has('montante'),
  );
}

/** ¿Debe preguntarse qué copiar (originales/fantasmas/ambos) antes de copiar? Solo si la selección
 *  incluye bajante/montante Y el origen tiene fantasmas: sin fantasmas en el origen la copia es
 *  directa. Ej: origen solo originales + selección bajante -> false. */
export function debePreguntarFantasmas(
  netSelections: Record<string, ReadonlySet<string>>,
  datos: SrcPlanData | null | undefined,
): boolean {
  return seleccionPideModalFantasmas(netSelections) && origenTieneFantasmas(datos);
}

/** Estado del casillero de una red: todo marcado, algo marcado o nada marcado.
 *  Ej: tipos {ramal, tributario} y selección {ramal} -> { allSelected: false, someSelected: true }. */
export function estadoSeleccionRed(
  tipos: ReadonlySet<string>,
  selTipos: ReadonlySet<string>,
): { allSelected: boolean; someSelected: boolean } {
  const allSelected = tipos.size > 0 && [...tipos].every((t) => selTipos.has(t));
  const someSelected = selTipos.size > 0 && !allSelected;
  return { allSelected, someSelected };
}
