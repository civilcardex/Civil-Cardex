/** Registro de callbacks del motor: los 12 setters onX de la clase asignan aquí sobre la
 *  instancia recibida (un solo lugar por callback, sin copias de estado). Ej: el visor llama
 *  engine.onSelect(cb) y el wrapper guarda cb en engine._onSelectCb vía setOnSelect. */
import type PlanoEngine from './PlanoEngine.ts';
import type {
  SelectCallback,
  StatusCallback,
  UpdateCallback,
  DirtyCallback,
} from './PlanoState.ts';
import type {
  RequestTextCallback,
  ContextMenuCallback,
  AccesorioModalCallback,
  TeeDecisionCallback,
  OpcionesCallback,
} from './engineStateFields.ts';

/** Guarda el aviso de selección del visor. Ej: setOnSelect(engine, cb) deja engine._onSelectCb = cb. */
export function setOnSelect(engine: PlanoEngine, cb: SelectCallback): void {
  engine._onSelectCb = cb;
}

/** Guarda el callback de mensajes de estado (barra inferior). Ej: engine._onStatusCb = cb. */
export function setOnStatus(engine: PlanoEngine, cb: StatusCallback): void {
  engine._onStatusCb = cb;
}

/** Guarda el pedido de texto libre desde el canvas. Ej: engine._onRequestTextCb = cb. */
export function setOnRequestText(engine: PlanoEngine, cb: RequestTextCallback): void {
  engine._onRequestTextCb = cb;
}

/** Guarda el callback del clic derecho/de contexto. Ej: engine._onContextMenuCb = cb. */
export function setOnContextMenu(engine: PlanoEngine, cb: ContextMenuCallback): void {
  engine._onContextMenuCb = cb;
}

/** Guarda el callback de actualización de datos del plano. Ej: engine._onUpdateCb = cb. */
export function setOnUpdate(engine: PlanoEngine, cb: UpdateCallback): void {
  engine._onUpdateCb = cb;
}

/** Guarda el callback de «trabajo sucio» (quien persiste a disco/BD). Ej: engine._onDirtyCb = cb. */
export function setOnDirty(engine: PlanoEngine, cb: DirtyCallback): void {
  engine._onDirtyCb = cb;
}

/** Guarda el callback de elementos borrados. Ej: engine._onDeleteCb = cb. */
export function setOnDelete(engine: PlanoEngine, cb: (ids: string[]) => void): void {
  engine._onDeleteCb = cb;
}

/** Guarda el aviso de cambio de red activa. Ej: engine._onActiveNetChangeCb = cb. */
export function setOnActiveNetChange(engine: PlanoEngine, cb: (net: string) => void): void {
  engine._onActiveNetChangeCb = cb;
}

/** Guarda el callback de alertas (título + mensaje). Ej: engine._onAlertCb = cb. */
export function setOnAlert(engine: PlanoEngine, cb: (title: string, msg: string) => void): void {
  engine._onAlertCb = cb;
}

/** Guarda el callback del modal de accesorio de una unión. Ej: engine._onAccesorioModalCb = cb. */
export function setOnAccesorioModal(engine: PlanoEngine, cb: AccesorioModalCallback): void {
  engine._onAccesorioModalCb = cb;
}

/** Conecta el diálogo de la decisión ÚNICA de una unión rci (Red Contra Incendio) ambigua. */
export function setOnTeeDecision(engine: PlanoEngine, cb: TeeDecisionCallback): void {
  engine._onTeeDecisionCb = cb;
}

/** Conecta el modal de opciones del re-enraizamiento: devuelve la opción elegida o -1 si cancela. */
export function setOnOpciones(engine: PlanoEngine, cb: OpcionesCallback): void {
  engine._onOpcionesCb = cb;
}

// Wrappers de prototipo (fallback del paso 3 cuando los de 1 línea no alcanzan el conteo):
// registrarCallbacks los cuelga en el prototipo desde el constructor, antes de initEngineState.
function onSelect(this: PlanoEngine, cb: SelectCallback): void {
  setOnSelect(this, cb);
}
function onStatus(this: PlanoEngine, cb: StatusCallback): void {
  setOnStatus(this, cb);
}
function onRequestText(this: PlanoEngine, cb: RequestTextCallback): void {
  setOnRequestText(this, cb);
}
function onContextMenu(this: PlanoEngine, cb: ContextMenuCallback): void {
  setOnContextMenu(this, cb);
}
function onUpdate(this: PlanoEngine, cb: UpdateCallback): void {
  setOnUpdate(this, cb);
}
function onDirty(this: PlanoEngine, cb: DirtyCallback): void {
  setOnDirty(this, cb);
}
function onDelete(this: PlanoEngine, cb: (ids: string[]) => void): void {
  setOnDelete(this, cb);
}
function onActiveNetChange(this: PlanoEngine, cb: (net: string) => void): void {
  setOnActiveNetChange(this, cb);
}
function onAlert(this: PlanoEngine, cb: (title: string, msg: string) => void): void {
  setOnAlert(this, cb);
}
function onAccesorioModal(this: PlanoEngine, cb: AccesorioModalCallback): void {
  setOnAccesorioModal(this, cb);
}
/** Conecta el diálogo de la decisión ÚNICA de una unión rci (Red Contra Incendio) ambigua. */
function onTeeDecision(this: PlanoEngine, cb: TeeDecisionCallback): void {
  setOnTeeDecision(this, cb);
}
/** Conecta el modal de opciones del re-enraizamiento: devuelve la opción elegida o -1 si cancela. */
function onOpciones(this: PlanoEngine, cb: OpcionesCallback): void {
  setOnOpciones(this, cb);
}

/** Registra los 12 setters onX en el prototipo. Lo llama el constructor como primera acción,
 *  antes de initEngineState/bind; jamás se invoca al evaluar este módulo. */
export function registrarCallbacks(ctor: typeof PlanoEngine): void {
  ctor.prototype.onSelect = onSelect;
  ctor.prototype.onStatus = onStatus;
  ctor.prototype.onRequestText = onRequestText;
  ctor.prototype.onContextMenu = onContextMenu;
  ctor.prototype.onUpdate = onUpdate;
  ctor.prototype.onDirty = onDirty;
  ctor.prototype.onDelete = onDelete;
  ctor.prototype.onActiveNetChange = onActiveNetChange;
  ctor.prototype.onAlert = onAlert;
  ctor.prototype.onAccesorioModal = onAccesorioModal;
  ctor.prototype.onTeeDecision = onTeeDecision;
  ctor.prototype.onOpciones = onOpciones;
}
