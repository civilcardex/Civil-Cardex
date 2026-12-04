import { initNetCounts } from './PlanoState.ts';
import type { IPlanoEngineCore } from './PlanoState.ts';

/** Historial de deshacer/rehacer del visor: fotos completas del dibujo (y sus cantidades de aparatos) antes de cada acción del usuario. */
import type {
  PlanoRamal,
  PlanoBajante,
  PlanoArea,
  PlanoDimension,
  PlanoTextAnnotation,
  PlanoGuideLine,
  CrossFloorGhost,
} from './PlanoState.ts';
import { cancelRamal, cancelArea } from './PlanoEngineDrawing.ts';
import { autoDetectRamalConnections } from './PlanoEngineNetwork.ts';
import { invalidarIndiceGeometria } from './renderers/frameIndex.ts';
import {
  APARATOS_BY_TRAMO_KEY,
  HYDRO_DATA_STORAGE_KEY,
  GAS_ACC_KEY,
} from '../../constants/storage-keys.ts';
import {
  loadFromStorage,
  saveToStorage,
  removeFromStorage,
} from '../../services/storageService.ts';
import { emitAparatosClear, EV_STORAGE } from '../../utils/fixtureEvents.ts';

const MAX_UNDO_STACK = 50;

// Ítem 1 (Ctrl+Z general): el historial es ÚNICO y cubre todo lo que modifica el estado —
// además de la geometría, los conteos de aparatos/accesorios. LECTURA/ESCRITURA vía
// storageService (con el prefijo `civilflow_`): las claves se guardan PREFIJADAS por
// saveToStorage — leer con localStorage crudo sin prefijo devolvía SIEMPRE null y el snapshot
// restauraba conteos vacíos (por eso el Ctrl+Z no borraba la cantidad de aparatos).
const COUNT_STORAGE_KEYS = [APARATOS_BY_TRAMO_KEY, HYDRO_DATA_STORAGE_KEY, GAS_ACC_KEY];

interface HistorySnapshot {
  ramales: PlanoRamal[];
  bajantes: PlanoBajante[];
  areas: PlanoArea[];
  dims: PlanoDimension[];
  textAnnots: PlanoTextAnnotation[];
  guideLines: PlanoGuideLine[];
  crossFloorGhosts: CrossFloorGhost[];
  counts: Record<string, string | null>;
  _netCounts: Record<string, { ramal: number; tributario: number }>;
  /** Hash FNV del contenido (captura): el dedupe lo compara ANTES de serializar. */
  hash: number;
}

function readCounts(): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  try {
    for (const k of COUNT_STORAGE_KEYS) {
      const parsed = loadFromStorage<unknown>(k, null);
      out[k] = parsed === null ? null : JSON.stringify(parsed);
    }
  } catch {
    /* storage no disponible (tests) — snapshot solo de geometría */
  }
  return out;
}

function writeCounts(counts: Record<string, string | null>): void {
  try {
    for (const k of COUNT_STORAGE_KEYS) {
      const v = counts[k];
      if (v === null || v === undefined) removeFromStorage(k);
      else saveToStorage(k, JSON.parse(v));
    }
    window.dispatchEvent(new Event(EV_STORAGE));
    // Refresco directo del panel de aparatos (además del evento EV_STORAGE).
    emitAparatosClear();
  } catch {
    /* ignore */
  }
}

function serializeState(s: Omit<HistorySnapshot, 'hash'> | HistorySnapshot): string {
  return JSON.stringify(s);
}

/** Mezcla FNV-1a de un entero (misma técnica que frameIndex.firmaGeometria). */
function mezclar(h: number, n: number): number {
  let x = h ^ (n | 0);
  x = Math.imul(x, 16777619);
  return x >>> 0;
}

/**
 * Hash barato del snapshot (sin construir strings — O(primitivas), ~10× más barato que
 * JSON.stringify). Solo sirve para descartar: hash DISTINTO = seguro distinto; hash IGUAL
 * se confirma con un stringify (collisión imposible en la práctica, cubierta igualmente).
 */
function hashDe(h: number, v: unknown, depth = 0): number {
  if (depth > 10) return mezclar(h, 0x3d);
  if (v === null || v === undefined) return mezclar(h, 0x7f);
  const t = typeof v;
  if (t === 'number') {
    const n = v as number;
    return mezclar(h, Number.isFinite(n) ? Math.round(n * 100) : 0x1ff);
  }
  if (t === 'boolean') return mezclar(h, v ? 1 : 0);
  if (t === 'string') {
    const s = v as string;
    for (let i = 0; i < s.length; i++) h = mezclar(h, s.charCodeAt(i));
    return mezclar(h, s.length);
  }
  if (Array.isArray(v)) {
    for (const x of v) h = hashDe(h, x, depth + 1);
    return mezclar(h, v.length);
  }
  if (t === 'object') {
    for (const k of Object.keys(v as object).sort()) {
      h = hashDe(h, k, depth + 1);
      h = hashDe(h, (v as Record<string, unknown>)[k], depth + 1);
    }
    return h;
  }
  return mezclar(h, 0x5a);
}

/** Colecciones del engine que viajan en cada snapshot (mismas claves en capture/restore). */
const SNAPSHOT_KEYS = [
  'ramales',
  'bajantes',
  'areas',
  'dims',
  'textAnnots',
  'guideLines',
  'crossFloorGhosts',
] as const;

/** Guarda la geometría de un arrastre para poder revertirlo sin registrar un deshacer. */
export function captureDragGeometry(engine: IPlanoEngineCore): () => void {
  const geometry = SNAPSHOT_KEYS.map((key) => [key, structuredClone(engine[key])] as const);
  return () => {
    for (const [key, value] of geometry) Object.assign(engine, { [key]: value });
  };
}

/** Vista LIGERA del estado (referencias, sin clonar): la usa el hash para descartar una
 *  captura duplicada ANTES de pagar el clonado. Nunca se guarda en la pila. */
function snapshotRef(e: IPlanoEngineCore): Omit<HistorySnapshot, 'hash'> {
  const snap = { counts: readCounts(), _netCounts: e._netCounts } as Omit<HistorySnapshot, 'hash'>;
  for (const k of SNAPSHOT_KEYS) {
    (snap as Record<string, unknown>)[k] = e[k as keyof IPlanoEngineCore];
  }
  return snap;
}

/** Congela el snapshot: la pila NO comparte referencias con el motor vivo. */
function congelar(ligero: Omit<HistorySnapshot, 'hash'>, hash: number): HistorySnapshot {
  const snap = { counts: ligero.counts, _netCounts: structuredClone(ligero._netCounts) } as Record<
    string,
    unknown
  >;
  for (const k of SNAPSHOT_KEYS) {
    snap[k] = structuredClone((ligero as Record<string, unknown>)[k]);
  }
  return { ...snap, hash } as unknown as HistorySnapshot;
}

function captureSnapshot(e: IPlanoEngineCore): HistorySnapshot {
  const ligero = snapshotRef(e);
  return congelar(ligero, hashDe(2166136261, ligero));
}

function restoreSnapshot(e: IPlanoEngineCore, snap: HistorySnapshot): void {
  for (const k of SNAPSHOT_KEYS) {
    (e as unknown as Record<string, unknown>)[k] = structuredClone(
      (snap as unknown as Record<string, unknown>)[k] ?? (k === 'crossFloorGhosts' ? [] : []),
    );
  }
  writeCounts(snap.counts || {});
  e._netCounts = structuredClone(snap._netCounts);
  // Las marcas de "esto lo escribió la detección" viven por identidad de objeto y los clones
  // restaurados las pierden: sin re-detectar, un ini/fin automático quedaba congelado como si
  // lo hubiera digitado el usuario y sobrevivía a mover la punta (se guardaba la conexión falsa).
  // Se corre aquí, sin pasar por markDirty: deshacer no es una edición nueva.
  autoDetectRamalConnections(e);
}

/** El "deshacer" del visor (Ctrl+Z / Ctrl+Y). Toma una foto del dibujo antes de cada cambio y
 *  vuelve a esa foto cuando el usuario deshace; con la foto también reviven las cantidades de
 *  aparatos y accesorios, que no viven en el dibujo sino en el almacenamiento del navegador.
 *  Ej: asignar un inodoro y pulsar Ctrl+Z quita el símbolo y su cantidad. */
export class PlanoHistory {
  private _engine: IPlanoEngineCore;
  private _undoStack: HistorySnapshot[] = [];
  private _redoStack: HistorySnapshot[] = [];
  private _isRestoring = false;
  // Ítem 1: pausa transitoria para operaciones compuestas (validaciones que escriben y
  // revierten, cambios multi-paso) — una acción de usuario = un snapshot, sin pasos muertos.
  // Contador (pausas anidables) + marca de tiempo: si una excepción deja la pausa huérfana
  // (resume nunca corre), el historial quedaba MUDO para siempre y el Ctrl+Z "no hacía nada"
  // con los aparatos recién asignados — saveSnapshot se auto-rearme tras 1s de pausa.
  private _pauseCount = 0;
  private _pausedAt = 0;
  // Grupo de gesto (ronda 2): mientras está abierto, las mutaciones intermedias NO apilan
  // entradas y al cerrar se apila UNA sola con el estado previo. A diferencia de pause(),
  // NO se auto-rearma: un arrastre puede durar más de 1 s sin perder el grupo.
  private _grupo = 0;
  private _grupoBase: HistorySnapshot | null = null;

  /** Abre un grupo de gesto: congela UNA foto del estado previo y calla las capturas
   *  intermedias. Un Ctrl+Z debe deshacer el gesto ENTERO, no cada punto del arrastre.
   *  Ej: arrastrar un bajante 40 pasos → un solo deshacer. */
  iniciarGrupo(): void {
    this._grupo++;
    if (this._grupo === 1 && !this._isRestoring) {
      this._grupoBase = captureSnapshot(this._engine);
    }
  }

  /** Cierra el grupo abierto por {@link iniciarGrupo}. Si el estado cambió respecto de la
   *  foto previa, apila ESA foto (no la actual): deshacer vuelve a como estaba antes.
   *  `silencio` = cancelación: no apila nada, el gesto no dejó rastro. */
  cerrarGrupo(silencio = false): void {
    if (this._grupo === 0) return;
    this._grupo--;
    if (this._grupo > 0) return;
    const base = this._grupoBase;
    this._grupoBase = null;
    if (!base || silencio || this._isRestoring) return;
    if (serializeState(base) === serializeState(snapshotRef(this._engine))) return;
    this._redoStack = [];
    this._undoStack.push(base);
    if (this._undoStack.length > MAX_UNDO_STACK) this._undoStack.shift();
  }

  constructor(engine: IPlanoEngineCore) {
    this._engine = engine;
  }

  /** Agrupa varios cambios en un solo paso de deshacer: mientras esté pausado no se guarda ninguna
   *  foto. Úsala en operaciones que escriben y luego revierten (validaciones, cambios en varios
   *  pasos) para que el usuario no tenga que deshacer paso por paso. */
  pause(): void {
    this._pauseCount++;
    this._pausedAt = Date.now();
  }

  /** Cierra la pausa abierta por {@link pause} y deja volver a guardar fotos. */
  resume(): void {
    if (this._pauseCount > 0) this._pauseCount--;
  }

  /** Guarda la foto actual para poder deshacer hasta aquí. No hace nada si el estado es idéntico
   *  al de la última foto: así un Ctrl+Z nunca se gasta en un cambio que no cambió nada. */
  saveSnapshot(): void {
    if (this._isRestoring) return;
    // Grupo de gesto abierto: la entrada la apila cerrarGrupo con la foto PREVIA, no cada
    // mutación intermedia (arrastrar 40 pasos = 1 deshacer, no 40).
    if (this._grupo > 0) return;
    if (this._pauseCount > 0) {
      if (Date.now() - this._pausedAt <= 1000) return;
      this._pauseCount = 0; // pausa huérfana (excepción): rearmar y guardar
    }
    // Dedupe SIN clonar: se calcula el hash sobre la vista ligera y solo se compara estado
    // cuando coincide. Un duplicado detectado aquí hace CERO clones y agrega CERO entradas
    // (los caminos de edición marcan dirty DOS veces por acción; sin esto el primer Ctrl+Z
    // restauraba una foto idéntica al estado actual y parecía no hacer nada).
    const ligero = snapshotRef(this._engine);
    const hash = hashDe(2166136261, ligero);
    const top = this._undoStack[this._undoStack.length - 1];
    if (top) {
      // hash distinto = seguramente distintos; hash igual se confirma con un stringify de cada
      // lado (colisiones del hash son posibles, el stringify las cierra sin clonar).
      // La vista ligera no lleva hash: se compara el estado sin él (undefined se omite al
      // serializar), así que la comparación es entre el mismo contenido.
      if (
        top.hash === hash &&
        serializeState({ ...top, hash: undefined }) === serializeState(ligero)
      )
        return;
    }
    this._redoStack = [];
    this._undoStack.push(congelar(ligero, hash));
    if (this._undoStack.length > MAX_UNDO_STACK) this._undoStack.shift();
  }

  /** Deshace lo último. Si hay una tubería o un área a medio dibujar, solo borra su último punto;
   *  si no, vuelve a la foto anterior y además limpia la selección.
   *  Ej: tras asignar un inodoro, un Ctrl+Z quita el símbolo y la cantidad. */
  undoLast(): void {
    const e = this._engine;

    if (e.activeRamal && e.activeRamal.pts.length > 1) {
      const ar = e.activeRamal;
      const last = ar.pts[ar.pts.length - 1];
      const prev = ar.pts[ar.pts.length - 2];
      const segLen = Math.hypot(last[0] - prev[0], last[1] - prev[1]);
      ar.totalL = +(ar.totalL - e.pxToM(segLen)).toFixed(3);
      if (ar.totalL < 0) ar.totalL = 0;
      ar.pts.pop();
      e._emitStatus(e._statusMsg());
      // Un punto menos en el trazado vivo: el índice 2D de la pasada anterior ya no sirve.
      invalidarIndiceGeometria(e);
      e.render();
      return;
    }

    if (e.activeRamal) {
      cancelRamal(e);
      return;
    }
    if (e.activeArea) {
      cancelArea(e);
      return;
    }

    if (this._undoStack.length < 2) return;

    this._isRestoring = true;

    // Empuja el estado actual (tope) al stack de redo antes de descartarlo
    const currentSnap = this._undoStack.pop()!;
    this._redoStack.push(currentSnap);

    // Restaura el estado previo (ahora en el tope)
    const snap = this._undoStack[this._undoStack.length - 1];
    restoreSnapshot(e, snap);

    e.selId = null;
    e._emitSelect(null);
    // La foto restaurada REEMPLAZA toda la geometría: sin subir la revisión del índice 2D,
    // este render (y el hit-testing de después) seguiría ofreciendo los puntos de conexión
    // del estado deshecho. Undo no es una edición nueva — no pasa por markDirty.
    invalidarIndiceGeometria(e);
    e.render();

    this._isRestoring = false;

    if (e._onDirtyCb) e._onDirtyCb();
    // Aviso a la UI (PdfViewer) para cerrar menú contextual/panel: muestran COPIAS congeladas
    // del elemento y el usuario las lee como "el aparato no se borró".
    try {
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('civilflow_undone'));
    } catch {
      /* ignore */
    }
  }

  /** Rehace lo que se acaba de deshacer. Se vacía solo en cuanto el usuario hace un cambio nuevo:
   *  ahí ya no tiene sentido "rehacer" lo que quedó en el pasado. */
  redoLast(): void {
    const e = this._engine;
    if (this._redoStack.length === 0) return;

    this._isRestoring = true;

    // Empuja el estado actual al stack de undo
    const currentSnap = captureSnapshot(e);
    this._undoStack.push(currentSnap);

    // Restaura el estado de redo
    const snap = this._redoStack.pop()!;
    restoreSnapshot(e, snap);

    e.selId = null;
    e._emitSelect(null);
    // Misma razón que undo: la foto REEMPLAZA la geometría — el índice 2D debe reconstruirse
    // antes de este render.
    invalidarIndiceGeometria(e);
    e.render();

    this._isRestoring = false;

    if (e._onDirtyCb) e._onDirtyCb();
  }

  /** Borra todo el dibujo (el botón Limpiar) y deja el historial con una sola foto: a partir de ahí
   *  ya no se puede deshacer el borrado. */
  clearAll(): void {
    const e = this._engine;
    e.ramales = [];
    e.dims = [];
    e.textAnnots = [];
    e.bajantes = [];
    e.areas = [];
    e.guideLines = [];
    e.activeRamal = null;
    e.activeArea = null;
    e.selId = null;
    initNetCounts(e);
    e._emitSelect(null);
    // Botón Limpiar: todo murió de golpe — el índice 2D debe reconstruirse antes de este
    // render o seguiría respondiendo por los ramales borrados.
    invalidarIndiceGeometria(e);
    e.render();
    this._undoStack = [];
    this._redoStack = [];
    this.saveSnapshot();
  }

  /** Vacía SOLO el historial (sin tocar el dibujo): se cargó otro piso y los snapshots
   *  del anterior ya no corresponden a lo que el motor muestra — un Ctrl+Z cross-piso
   *  restauraba contenido viejo bajo el id del piso nuevo y el autosave lo persistía
   *  como fotocopia. El saveSnapshot posterior a loadWork deja la foto del piso nuevo. */
  reset(): void {
    this._undoStack = [];
    this._redoStack = [];
  }
}
