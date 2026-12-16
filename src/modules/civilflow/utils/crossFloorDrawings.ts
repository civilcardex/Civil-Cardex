/** Lectura/escritura por plano del doc guardado de cada piso (clave `civilflow_trazos_<id>` vía TRAZOS_PREFIX 'trazos_') + origen de calibración por piso — sin operaciones de fantasmas.
 *  Ej: loadData(2) lee 'civilflow_trazos_2'; saveData(2, data) lo escribe en navegador y BD. */
import { loadFromStorage, saveToStorage, saveTrazosToDB } from '../services/storageService.ts';
import { PLANS_META_KEY, TRAZOS_PREFIX, TRAZOS_PLAN_PREFIX } from '../constants/storage-keys.ts';
import type { CrossFloorGhost } from '../lib/shared/crossFloorGhostTypes.ts';

/** ¿Hay copia guardada de este piso en el navegador? Si NO la hay no se escribe nada: el guardado es destructivo y borraría el piso entero.
 *  Ej: piso 2 con 'civilflow_trazos_2' en localStorage → true (se puede escribir); sin esa clave → false y el caller no debe escribir. */
export function hasCachedPlan(planId: string | number): boolean {
  try {
    return localStorage.getItem(TRAZOS_PLAN_PREFIX + String(planId)) != null;
  } catch {
    return true; // sin localStorage accesible: no bloquear (comportamiento previo)
  }
}

/** Origen de calibración guardado DENTRO del dibujo del piso (vía vieja; hoy se prefiere origenDePlan, que mira primero los metadatos) — respaldo cuando la metadata no trae origen.
 *  Ej: doc del piso con origen {x_px:120, y_px:80} → devuelve ese punto; sin origen numérico → null. */
function origenDeTrazos(planId: string): { x_px: number; y_px: number } | null {
  try {
    const raw = loadFromStorage<{ origen?: { x_px?: number; y_px?: number } | null } | null>(
      TRAZOS_PREFIX + planId,
      null,
    );
    const o = raw?.origen;
    return o && typeof o.x_px === 'number' && typeof o.y_px === 'number'
      ? { x_px: o.x_px, y_px: o.y_px }
      : null;
  } catch {
    return null;
  }
}

/** Punto físico que se marcó como origen al calibrar la lámina de este piso: gracias a él se compara el mismo punto del edificio entre pisos aunque las láminas estén corridas.
 *  Ej: con origen {x_px:120, y_px:80} en metadatos devuelve ese punto; sin metadatos, cae al origen guardado dentro del doc del piso. */
export function origenDePlan(planId: string): { x_px: number; y_px: number } | null {
  try {
    const meta = loadFromStorage<
      Array<{ id: number | string; origen?: { x_px?: number; y_px?: number } | null }>
    >(PLANS_META_KEY, []);
    const om = meta.find((p) => String(p.id) === String(planId))?.origen;
    if (om && typeof om.x_px === 'number' && typeof om.y_px === 'number')
      return { x_px: om.x_px, y_px: om.y_px };
  } catch {
    // meta corrupto: caer al doc
  }
  return origenDeTrazos(planId);
}

/** Convierte un punto del "mundo" de un piso al de otro (restando el origen de cada uno) para que el mismo punto físico coincida entre láminas corridas; si algún piso no tiene origen marcado, lo devuelve igual.
 *  Ej: (200,150) px en P1 (origen 50,50) → P2 (origen 20,30) da (170,130) px. */
export function aFrameDe(
  pt: { x: number; y: number },
  fromPlanId: string,
  toPlanId: string,
): { x: number; y: number } {
  const oF = origenDePlan(fromPlanId);
  const oT = origenDePlan(toPlanId);
  if (!oF || !oT) return pt;
  return { x: pt.x - oF.x_px + oT.x_px, y: pt.y - oF.y_px + oT.y_px };
}

/** Ramal LD_ (ramal desvio entrepisos) tal como se guarda en el doc del piso: geometría de
 *  2 puntos, etiqueta visible, diámetro y bandera `bloqueado` (no se arrastra ni renumera como
 *  una tubería real). Ej: { id:'LD_BAN1', label:'RAF4', bloqueado:true }. */
export interface LocalLdesvioRamal {
  id: string;
  net: string;
  tipo: 'ramal';
  padre: null;
  pts: number[][];
  totalL: number;
  label: string;
  ini: string;
  fin: string;
  piso: string;
  dz: string;
  uc: number;
  labelX: number;
  labelY: number;
  labelAngle: number;
  material: string;
  diametro: string;
  pendiente: number;
  bloqueado: boolean;
}

// Bajante tal como viaja en el JSON de trazos — solo los campos que este módulo lee/escribe;
// el resto de propiedades del elemento viajan junto al objeto sin declararse aquí.
/** Bajante del doc guardado, recortado a lo que este módulo toca: posición, código visible,
 *  punteros entre pisos (descargaEnId/origenId), anillo de desplazamientos y datos de etiqueta
 *  del fantasma. Ej: BAN1 con origenId 'BAN2' apuntando al piso de arriba. */
export interface StoredBajante {
  id: string;
  x?: number;
  y?: number;
  code?: string;
  nptBase?: number;
  pisoBase?: string;
  descargaEnId?: string | null;
  origenId?: string | null;
  desplazamientos?: Record<string, { dx: number; dy: number; Ldesvio?: string }>;
  ghostData?: Record<string, { direccion?: string; labelX?: number; labelY?: number }>;
}

/** Doc de dibujo COMPLETO de un piso (la clave `civilflow_trazos_<id>`): ts (marca de tiempo en ms) del último guardado, layout de asociación, scaleM (escala metros por pixel) y las colecciones — fantasmas XFG (fantasma entrepisos), ramales (incluidos los LD_ (ramal desvio entrepisos)) y bajantes.
 *  Se lee y se guarda entero. Ej: el piso 2 con scaleM 0.5 y un fantasma de BAN1 → ese objeto completo, tal cual viaja entre navegador y base de datos. */
export interface LocalGhostDrawingData {
  ts?: number;
  // Marca de versión del layout de asociación (2 = layout nuevo: fantasma+Ldesvio en el
  // piso inferior). La migración la escribe y la usa como guard de idempotencia.
  assocLayout?: number;
  scaleM?: number;
  crossFloorGhosts?: CrossFloorGhost[];
  ramales?: LocalLdesvioRamal[];
  bajantes?: StoredBajante[];
}

/** Lee el dibujo guardado de un piso (lo que se ve en el canvas: ramales, bajantes, fantasmas…). Devuelve un objeto vacío si el piso no tiene nada guardado.
 *  Ej: loadData(2) sin doc previo → {}; con doc → el objeto guardado en 'civilflow_trazos_2'. */
export function loadData(planId: string | number): LocalGhostDrawingData {
  const raw = loadFromStorage<LocalGhostDrawingData | null>(TRAZOS_PREFIX + planId, null);
  return raw || {};
}
/** Guarda el dibujo de un piso en el navegador Y en la base de datos — ambas copias quedan con el mismo contenido.
 *  Ej: saveData(2, data) escribe 'civilflow_trazos_2' en el navegador y sube el mismo objeto a la base de datos. */
export function saveData(planId: string | number, data: LocalGhostDrawingData): void {
  data.ts = Date.now();
  saveToStorage(TRAZOS_PREFIX + planId, data);
  saveTrazosToDB(String(planId), data);
}
