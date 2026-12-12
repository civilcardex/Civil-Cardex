/** E/S (entrada/salida) de trazos entrepisos por piso (XFG (fantasma entrepisos)/LD_ (ramal desvio entrepisos)) sin ciclos de import.
 *  Ej: writeCrossFloorGhost(2, ghost) escribe el marcador en el piso 2 sin que ese piso esté abierto; loadData(2) lo lee de vuelta. */
import { loadFromStorage, saveToStorage, saveTrazosToDB } from '../services/storageService.ts';
import { devError } from '../../../utils/devError.ts';
import { PLANS_META_KEY, TRAZOS_PREFIX, TRAZOS_PLAN_PREFIX } from '../constants/storage-keys.ts';
import { NETS } from '../lib/PlanoEngine/PlanoState.ts';
import type { CrossFloorGhost } from '../lib/shared/crossFloorGhostTypes.ts';
import { listRawKeys } from '../services/storage/localStorage.ts';
import { isLdesvioRamalId, restaurarAsociacionesDesdeLocal } from './restoreAssociations.ts';

export { isLdesvioRamalId, restaurarAsociacionesDesdeLocal };

export type { CrossFloorGhost };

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

// Escribe (o reemplaza, si ya existe uno del mismo origen) un fantasma entre pisos en el
// almacenamiento crudo del piso DESTINO — el piso destino no necesita estar cargado/activo.
/** Deja el marcador XFG (fantasma entrepisos) del bajante origen en el piso DESTINO, escribiendo
 *  directo a su storage (ese piso no necesita estar abierto). Reemplaza uno previo del mismo
 *  origen. Ej: asociar BAN1-P1 → P2 deja en el piso 2 el marcador de BAN1 (4 UC (Unidades de Consumo) heredados). */
export function writeCrossFloorGhost(targetPlanId: string | number, ghost: CrossFloorGhost): void {
  if (!hasCachedPlan(targetPlanId)) {
    devError(
      `[ASSOC] ghost a piso ${targetPlanId} sin caché local: no se escribe (evita fabricar doc vacío sobre BD)`,
    );
    return;
  }
  const data = loadData(targetPlanId);
  const list = (data.crossFloorGhosts || []).filter(
    (g) => !(g.sourcePlanId === ghost.sourcePlanId && g.sourceBajanteId === ghost.sourceBajanteId),
  );
  list.push(ghost);
  data.crossFloorGhosts = list;
  saveData(targetPlanId, data);
}

// Quita cualquier fantasma que este bajante origen específico haya puesto en `targetPlanId` — se
// usa al re-asociar a otro piso (o limpiar la asociación) para que un fantasma viejo no se quede
// en el piso que ya no es el destino.
/** Quita del piso destino el XFG (fantasma entrepisos) puesto por ese bajante origen — al
 *  re-asociar o desasociar, el marcador no debe quedarse en un piso que ya no es el destino.
 *  Ej: removeCrossFloorGhost(2, '1', 'BAN1') borra solo el fantasma de BAN1 del piso 1 que viva en el 2; si no había, no guarda nada. */
export function removeCrossFloorGhost(
  targetPlanId: string | number,
  sourcePlanId: string | number,
  sourceBajanteId: string,
): void {
  const data = loadData(targetPlanId);
  const list = (data.crossFloorGhosts || []).filter(
    (g) => !(g.sourcePlanId === String(sourcePlanId) && g.sourceBajanteId === sourceBajanteId),
  );
  if (list.length === (data.crossFloorGhosts || []).length) return;
  data.crossFloorGhosts = list;
  saveData(targetPlanId, data);
}

// Claves REALES ('civilflow_trazos_<id>') de los pisos con doc guardado, fotografiadas al
// entrar a un barrido batch: los escrituras del barrido van sobre claves que YA existen
// (saveData no crea pisos), así que la foto no se queda vieja a mitad de operación.
/** Lista las claves de localStorage de todos los pisos con doc de dibujo guardado — para barrer solo pisos que ya existen, sin fabricar pisos nuevos.
 *  Ej: con pisos 1 y 2 guardados → ['civilflow_trazos_1', 'civilflow_trazos_2']. */
function clavesPisosTrazos(): string[] {
  const claves: string[] = [];
  claves.push(...listRawKeys(TRAZOS_PLAN_PREFIX));
  return claves;
}

// Recorre el localStorage de TODOS los pisos y quita cualquier fantasma entre pisos que
// referencie al bajante origen dado. Se llama cuando se borra un bajante — los fantasmas viejos
// en otros pisos deben limpiarse.
/** Barrido por TODOS los pisos guardados que quita los XFG (fantasma entrepisos) de un bajante
 *  borrado — sin esto, el marcador huérfano quedaba dibujado en cada piso que lo espejaba.
 *  Ej: al borrar BAN1 en su piso 1, esta llamada limpia su marcador espejo del piso 2 (y de cualquier otro piso). */
export function removeCrossFloorGhostsBySource(
  sourcePlanId: string | number | null,
  sourceBajanteId: string,
): void {
  removeCrossFloorGhostsBySourceBatch(sourcePlanId, [sourceBajanteId]);
}

// Versión batch del barrido anterior: UNA lectura de cada piso y UN guardado por piso tocado,
// aunque la operación borre N bajantes (el borrado en conjunto llamaba a la individual N veces
// = N barridos completos del localStorage). Mismo resultado final: cada piso queda sin los
// fantasmas de los orígenes dados.
/** Quita de TODOS los pisos los XFG (fantasma entrepisos) puestos por CUALQUIERA de los bajantes origen dados, con un solo barrido del localStorage (1 lectura y máx. 1 guardado por piso tocado) — borrar N bajantes de una vez no costaría N barridos.
 *  Devuelve cuántos fantasmas eliminó (0 si ninguno coincidía). Ej: borrar BAN1..BAN20 → 1 barrido limpia sus marcadores en los pisos 2..10 y devuelve el total quitado. */
export function removeCrossFloorGhostsBySourceBatch(
  sourcePlanId: string | number | null,
  sourceBajanteIds: readonly string[],
): number {
  if (sourcePlanId == null || sourceBajanteIds.length === 0) return 0;
  const sp = String(sourcePlanId);
  const ids = new Set(sourceBajanteIds);
  let eliminados = 0;
  // saveToStorage prefija las claves de localStorage con 'civilflow_', así que TRAZOS_PREFIX
  // ('trazos_') se vuelve 'civilflow_trazos_' (== TRAZOS_PLAN_PREFIX) en el almacenamiento real.
  // Se itera por clave completa prefijada para ubicar los datos de trazado de cada piso y
  // despojarlos de los fantasmas que coincidan.
  for (const k of clavesPisosTrazos()) {
    const targetPlanId = k.slice(TRAZOS_PLAN_PREFIX.length);
    if (targetPlanId === sp) continue; // same floor, skip
    try {
      const data: LocalGhostDrawingData = JSON.parse(localStorage.getItem(k) || '{}');
      if (!data.crossFloorGhosts?.length) continue;
      const before = data.crossFloorGhosts.length;
      data.crossFloorGhosts = data.crossFloorGhosts.filter(
        (g) => !(g.sourcePlanId === sp && ids.has(g.sourceBajanteId)),
      );
      if (data.crossFloorGhosts.length === before) continue;
      eliminados += before - data.crossFloorGhosts.length;
      saveData(targetPlanId, data);
    } catch {
      continue;
    }
  }
  return eliminados;
}

// Id determinista para el conector Ldesvio de un bajante origen — uno por origen, siempre
// sobrescribible al re-ejecutar create con el mismo sourceBajanteId, y removible directo por id
// sin tener que buscar/adivinar qué número secuencial de ramal le tocó. Deliberadamente NO tiene
// la forma `${netPrefix}\d+` (ver la regex de conteo de PlanoPersistence.ts al cargar), así
// nunca consume un número de ramal real.
/** Id determinista del conector LD_ (ramal desvio entrepisos) de un bajante origen:
 *  `LD_<bajanteId>` — siempre el mismo, así se reemplaza o borra directo sin adivinar qué
 *  número de ramal le tocó. Ej: el LD_ de BAN1 siempre es 'LD_BAN1'. */
export function ldesvioIdFor(sourceBajanteId: string): string {
  return `LD_${sourceBajanteId}`;
}

// El `id` del Ldesvio es una clave estable y determinista (para buscar/limpiar) — su `label` (lo
// que realmente se imprime en el dibujo) debe leerse como el de cualquier otro ramal, p. ej.
// "R12", o imprime el id interno crudo ("LD_BAN1...") en el plano. Espeja el mismo escaneo que
// hace `PlanoPersistence.ts` al cargar: máximo `${prefix}N` existente para esta red, +1 — pero
// solo entre ramales REALES (nunca otro Ldesvio, que de entrada nunca coincide con ese patrón,
// así que no hace falta exclusión especial).
// IMPORTANTE: se escanean id Y label — el id del LD (`LD_BAN1`) nunca coincide con el patrón,
// así que mirar solo el id dejaba sus labels fuera del conteo y cada LD nuevo repetía el
// número (varios LD con "RS1"). Los allocators de ramales reales ya miran ambos.
/** Siguiente etiqueta libre para un ramal de una red (máximo existente + 1, mirando id Y label) — el LD_ (ramal desvio entrepisos) imprime esta etiqueta, no su id interno crudo.
 *  @param net - id de la red; @param existingRamales - ramales ya existentes en el piso (af (Agua Fría) → 'RAF', san (Sanitaria) → 'RS').
 *  @returns la etiqueta; ej. con RAF1 y RAF3 en af → 'RAF4'. */
export function nextRamalLabel(
  net: string,
  existingRamales: Array<{ id?: string; label?: string }>,
): string {
  const netDef = NETS.find((n) => n.id === net);
  const prefix = netDef?.lbl || 'R';
  const re = new RegExp('^' + prefix + '(\\d+)$');
  let maxN = 0;
  for (const r of existingRamales) {
    for (const cand of [r.id, r.label]) {
      const m = (cand || '')?.match(re);
      if (m) maxN = Math.max(maxN, parseInt(m[1], 10));
    }
  }
  return `${prefix}${maxN + 1}`;
}

/** Construye el objeto del ramal LD_ (ramal desvio entrepisos) listo para guardar: 2 puntos, largo real calculado con scaleM (escala metros por pixel), etiqueta perpendicular al tramo y pendiente estándar 2%. Puro — no toca storage ni engine; el caller decide dónde guardarlo.
 *  Ej: de (0,0) a (96,0) px con scaleM 0.5 m/px → pts [[0,0],[96,0]] y totalL 1.27 m. */
export function buildLdesvioRamal(
  id: string,
  label: string,
  net: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  diametro: string,
  pisoNivel: number,
  scaleM: number,
  bloqueado: boolean = true,
): LocalLdesvioRamal {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const distPx = Math.hypot(dx, dy);
  let lblAngle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (lblAngle > 90) lblAngle -= 180;
  if (lblAngle < -90) lblAngle += 180;
  const perpX = -dy / (distPx || 1);
  const perpY = dx / (distPx || 1);
  return {
    id,
    net,
    tipo: 'ramal',
    padre: null,
    pts: [
      [x1, y1],
      [x2, y2],
    ],
    totalL: +((distPx / 96) * 2.54 * scaleM).toFixed(3),
    label,
    ini: '',
    fin: '',
    piso: String(pisoNivel),
    dz: '',
    uc: 0,
    labelX: (x1 + x2) / 2 + perpX * 25,
    labelY: (y1 + y2) / 2 + perpY * 25,
    labelAngle: Math.round(lblAngle),
    material: '',
    diametro: diametro || '',
    pendiente: 2,
    bloqueado,
  };
}

// Crea (o reemplaza, si ya existe uno del mismo origen) el ramal conector "Ldesvio" en el piso
// PROPIO del bajante ORIGEN — la contraparte visual del fantasma escrito en el piso destino: el
// fantasma muestra dónde llega la tubería, este ramal muestra el desvío (posiblemente diagonal)
// que recorre antes de llegar, en el piso al que el desvío pertenece. Escribe directo al
// almacenamiento de ese piso — apropiado cuando ese piso NO es el cargado actualmente (el caller
// debe empujar al engine.ramales vivo en su lugar, cuando lo es, para que el autosave no pise
// esto).
/** Crea (o reemplaza) el ramal LD_ (ramal desvio entrepisos) del bajante origen en su propio
 *  piso: el desvío —a veces diagonal— que la tubería recorre antes de llegar al fantasma del
 *  otro piso. Ej: BAN1 baja en diagonal hacia el XFG (fantasma entrepisos) del piso 2 → queda 'LD_BAN1' con su label. */
export function createCrossFloorLdesvioRamal(
  planId: string | number,
  sourceBajanteId: string,
  net: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  diametro: string,
  pisoNivel: number,
): void {
  if (!hasCachedPlan(planId)) {
    devError(
      `[ASSOC] Ldesvio a piso ${planId} sin caché local: no se escribe (evita fabricar doc vacío sobre BD)`,
    );
    return;
  }
  const data = loadData(planId);
  const id = ldesvioIdFor(sourceBajanteId);
  const existing = (data.ramales || []).find((r) => r.id === id);
  const label = existing?.label || nextRamalLabel(net, data.ramales || []);
  const ramal = buildLdesvioRamal(
    id,
    label,
    net,
    x1,
    y1,
    x2,
    y2,
    diametro,
    pisoNivel,
    data.scaleM || 0.5,
    existing ? existing.bloqueado : true,
  );
  data.ramales = [...(data.ramales || []).filter((r) => r.id !== id), ramal];
  saveData(planId, data);
}

// Quita el conector Ldesvio determinista del bajante origen dado del almacenamiento propio de
// `planId` — se usa al limpiar/re-apuntar una asociación para que el ramal de desvío viejo no
// quede rondando.
/** Borra el ramal LD_ (ramal desvio entrepisos) de ese bajante origen del piso dado — al limpiar
 *  o re-apuntar una asociación, el desvío viejo no debe quedar rondando el dibujo.
 *  Ej: removeCrossFloorLdesvioRamal(1, 'BAN1') borra 'LD_BAN1' del piso 1; si no estaba, no guarda nada. */
export function removeCrossFloorLdesvioRamal(
  planId: string | number,
  sourceBajanteId: string,
): void {
  const data = loadData(planId);
  const id = ldesvioIdFor(sourceBajanteId);
  const before = (data.ramales || []).length;
  data.ramales = (data.ramales || []).filter((r) => r.id !== id);
  if (data.ramales.length === before) return;
  saveData(planId, data);
}

// Barre el localStorage de TODOS los pisos por fantasmas entre pisos cuyo `sourceBajanteId`
// coincida con el padre dado y actualiza un solo campo en cada uno. Se llama cuando cambia el
// diámetro o la dirección del bajante padre — sin esto el fantasma espejo en el piso destino
// sigue leyendo el valor viejo.
/** Propaga un cambio del bajante origen (diámetro o dirección) a TODOS los XFG (fantasma
 *  entrepisos) que lo espejan en otros pisos. Ej: BAN1 pasa a dNominal '4"' → cada marcador
 *  espejo se actualiza (si no, seguiría mostrando el diámetro viejo en el otro piso). */
export function updateCrossFloorGhostFieldBySource(
  sourcePlanId: string | number,
  sourceBajanteId: string,
  field: 'dNominal' | 'parentDireccion',
  value: string,
): void {
  updateCrossFloorGhostFieldBySourceBatch(sourcePlanId, [
    { bajanteId: sourceBajanteId, field, value },
  ]);
}

// Versión batch: N cambios de campo de una misma operación aplican con UN barrido (cada piso
// se lee una vez y —si algo cambió— se guarda una vez). Los items se aplican EN ORDEN, así que
// repetir (bajanteId, field) equivale a las llamadas individuales consecutivas (gana la última).
/** Propaga VARIOS cambios de campo (dNominal (diámetro nominal)/parentDireccion) de bajantes origen a sus XFG (fantasma entrepisos) espejos en otros pisos, con un solo barrido del localStorage (1 lectura y máx. 1 guardado por piso tocado).
 *  Ej: 5 bajantes cambian de diámetro → 1 barrido actualiza sus 5 espejos en los demás pisos, en vez de 5 barridos. */
export function updateCrossFloorGhostFieldBySourceBatch(
  sourcePlanId: string | number,
  items: ReadonlyArray<{ bajanteId: string; field: 'dNominal' | 'parentDireccion'; value: string }>,
): void {
  if (items.length === 0) return;
  const sp = String(sourcePlanId);
  const cambiosPorId = new Map<
    string,
    Array<{ field: 'dNominal' | 'parentDireccion'; value: string }>
  >();
  for (const it of items) {
    const lista = cambiosPorId.get(it.bajanteId);
    if (lista) lista.push({ field: it.field, value: it.value });
    else cambiosPorId.set(it.bajanteId, [{ field: it.field, value: it.value }]);
  }
  for (const k of clavesPisosTrazos()) {
    const targetPlanId = k.slice(TRAZOS_PLAN_PREFIX.length);
    if (targetPlanId === sp) continue; // mismo piso, salta — el bajante padre se actualiza ahí directo
    try {
      const data: LocalGhostDrawingData = JSON.parse(localStorage.getItem(k) || '{}');
      if (!data.crossFloorGhosts?.length) continue;
      let dirty = false;
      for (let j = 0; j < data.crossFloorGhosts.length; j++) {
        const g = data.crossFloorGhosts[j];
        if (g.sourcePlanId !== sp) continue;
        const cambios = cambiosPorId.get(g.sourceBajanteId);
        if (!cambios) continue;
        for (const { field, value } of cambios) {
          const current = (data.crossFloorGhosts[j] as unknown as Record<string, unknown>)[field];
          if (current !== value) {
            data.crossFloorGhosts[j] = { ...data.crossFloorGhosts[j], [field]: value };
            dirty = true;
          }
        }
      }
      if (dirty) saveData(targetPlanId, data);
    } catch {
      continue;
    }
  }
}

// Barre el localStorage de TODOS los pisos por un fantasma entre pisos cuyo `sourceBajanteId`
// coincida con el bajante ORIGEN dado y actualiza su x/y — se llama después de que ese bajante
// termina de arrastrarse en su propio piso, para que un fantasma que lo espeja en otro piso
// (creado vía el selector "Destino" u "Origen" — ambos dependen de descargaEnId/sourceBajanteId
// igual) no se quede pegado en su posición de creación.
/** Tras arrastrar el bajante origen, mueve sus XFG (fantasma entrepisos) espejos en los demás pisos, traduciendo (x, y) del frame origen al de cada destino (aFrameDe) — sin traducirlos, el marcador quedaba corrido entre hojas desalineadas.
 *  Ej: BAN1 arrastrado a (300,200) px en P1 → su espejo en P2 se reposiciona ya traducido, no queda pegado en su posición de creación. */
export function updateCrossFloorGhostPositionBySource(
  sourcePlanId: string | number,
  sourceBajanteId: string,
  x: number,
  y: number,
): void {
  updateCrossFloorGhostPositionBySourceBatch(sourcePlanId, [{ bajanteId: sourceBajanteId, x, y }]);
}

// Versión batch del re-anclaje: una operación que mueve VARIOS bajantes origen (p. ej. arrastrar
// una selección múltiple) re-ancla todos sus espejos con UN barrido (1 lectura y máx. 1 guardado
// por piso). Los items se aplican EN ORDEN — igual que llamadas individuales consecutivas — y
// cada (x, y) se traduce al frame de cada piso destino con aFrameDe, como en la individual.
/** Re-ancla los XFG (fantasma entrepisos) de VARIOS bajantes origen tras moverlos, con un solo
 *  barrido del localStorage. Ej: arrastrar 20 bajantes → 1 barrido reposiciona sus 20 espejos
 *  en los demás pisos, en vez de 20 barridos. */
export function updateCrossFloorGhostPositionBySourceBatch(
  sourcePlanId: string | number,
  items: ReadonlyArray<{ bajanteId: string; x: number; y: number }>,
): void {
  if (items.length === 0) return;
  const sp = String(sourcePlanId);
  const movsPorId = new Map<string, Array<{ x: number; y: number }>>();
  for (const it of items) {
    const lista = movsPorId.get(it.bajanteId);
    if (lista) lista.push({ x: it.x, y: it.y });
    else movsPorId.set(it.bajanteId, [{ x: it.x, y: it.y }]);
  }
  for (const k of clavesPisosTrazos()) {
    const targetPlanId = k.slice(TRAZOS_PLAN_PREFIX.length);
    if (targetPlanId === sp) continue;
    try {
      const data: LocalGhostDrawingData = JSON.parse(localStorage.getItem(k) || '{}');
      if (!data.crossFloorGhosts?.length) continue;
      let dirty = false;
      for (let j = 0; j < data.crossFloorGhosts.length; j++) {
        const g = data.crossFloorGhosts[j];
        if (g.sourcePlanId !== sp) continue;
        const movs = movsPorId.get(g.sourceBajanteId);
        if (!movs) continue;
        for (const { x, y } of movs) {
          // (x,y) llegan en el frame del piso origen: traducirlos al frame de CADA piso destino
          // — los ghosts viven en el frame de su anfitrión (misma regla que bajanteAssociation
          // al crearlos; sin esto, arrastrar el bajante origen desplazaba el ghost espejo).
          const xy = aFrameDe({ x, y }, sp, targetPlanId);
          if (data.crossFloorGhosts[j].x !== xy.x || data.crossFloorGhosts[j].y !== xy.y) {
            data.crossFloorGhosts[j] = { ...data.crossFloorGhosts[j], x: xy.x, y: xy.y };
            dirty = true;
          }
        }
      }
      if (dirty) saveData(targetPlanId, data);
    } catch {
      continue;
    }
  }
}
