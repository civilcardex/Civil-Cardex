/** Emisores y triggers del motor: notifican selección/estado/borrado al visor (limpiando las cajas de render del objeto) y disparan alertas y modales.
 * Ej: _emitSelect(rest) entrega el elemento SIN _circ/_box (caché de render, no datos de negocio).
 */
import type { IPlanoEngineCore } from './PlanoState.ts';
import type {
  PlanoRamal,
  PlanoBajante,
  PlanoArea,
  PlanoTextAnnotation,
  PlanoDimension,
} from './PlanoState.ts';

/** Callbacks del visor que usan los emisores: solo los 7 ganchos _on...Cb (selección, estado, borrado, alertas, modales); cada campo es OPCIONAL — si falta, el emisor simplemente no avisa.
 * El parámetro es EngineCallbacks | IPlanoEngineCore: hoy pasa el core completo y un engine mínimo solo con callbacks también sirve. Ej: emitStatus no lanza sin _onStatusCb registrado.
 */
interface EngineCallbacks {
  _onStatusCb?: ((msg: string) => void) | null;
  _onSelectCb?: ((el: Record<string, unknown> | null) => void) | null;
  _onDeleteCb?: ((ids: string[]) => void) | null;
  _onAlertCb?: ((title: string, msg: string) => void) | null;
  _onOpcionesCb?: ((title: string, msg: string, opciones: string[]) => Promise<number>) | null;
  _onAccesorioModalCb?:
    | ((data: {
        ramalId: string;
        angleDeg: number;
        junctionIndex: number;
        point: number[];
        net: string;
        isTee?: boolean;
      }) => void)
    | null;
  _onTeeDecisionCb?: ((data: { punto: number[]; opciones: string[] }) => void) | null;
}

type CbsWithAlert = IPlanoEngineCore & {
  _onStatusCb: ((msg: string) => void) | null;
  _onSelectCb: ((rest: unknown) => void) | null;
  _onDeleteCb: ((ids: string[]) => void) | null;
  _onAlertCb: ((title: string, msg: string) => void) | null;
  _onOpcionesCb: ((title: string, msg: string, opciones: string[]) => Promise<number>) | null;
  _onAccesorioModalCb:
    | ((data: {
        ramalId: string;
        angleDeg: number;
        junctionIndex: number;
        point: number[];
        net: string;
        isTee?: boolean;
      }) => void)
    | null;
  _onTeeDecisionCb: ((data: { punto: number[]; opciones: string[] }) => void) | null;
};

export function emitStatus(engine: EngineCallbacks | IPlanoEngineCore, msg: string): void {
  const eng = engine as CbsWithAlert;
  if (eng._onStatusCb) eng._onStatusCb(msg);
}

/** Avisa al visor qué elemento quedó seleccionado, sin las cajas de render internas (`_circ`, `_ghost`, `_box`…: son de pantalla, no del modelo). Con `null` avisa deselección. Ej: seleccionar un ramal → copia limpia con id/red/puntos, cero campos `_box`. */
export function emitSelect(
  engine: EngineCallbacks | IPlanoEngineCore,
  el: PlanoRamal | PlanoBajante | PlanoArea | PlanoTextAnnotation | PlanoDimension | null,
): void {
  const eng = engine as CbsWithAlert;
  if (!eng._onSelectCb) return;
  if (!el) {
    eng._onSelectCb(null);
    return;
  }
  const rest: Record<string, unknown> = { ...el };
  delete rest._circ;
  delete rest._ghost;
  delete rest._box;
  delete rest._polyBox;
  delete rest._labelBox;
  delete rest._etiquetaBoxIni;
  delete rest._etiquetaBoxFin;
  eng._onSelectCb(rest);
}

export function emitDelete(engine: EngineCallbacks | IPlanoEngineCore, ids: string[]): void {
  const eng = engine as CbsWithAlert;
  if (eng._onDeleteCb) eng._onDeleteCb(ids);
}

export function triggerAlert(
  engine: EngineCallbacks | IPlanoEngineCore,
  title: string,
  msg: string,
): void {
  const eng = engine as CbsWithAlert;
  if (eng._onAlertCb) eng._onAlertCb(title, msg);
}

/** Modal de opciones: resuelve cuando el usuario elige (o -1 si cancela). */
export function triggerOpciones(
  engine: EngineCallbacks | IPlanoEngineCore,
  title: string,
  msg: string,
  opciones: string[],
): Promise<number> {
  const eng = engine as CbsWithAlert;
  if (eng._onOpcionesCb) return eng._onOpcionesCb(title, msg, opciones);
  return Promise.resolve(-1);
}

export function triggerAccesorioModal(
  engine: EngineCallbacks | IPlanoEngineCore,
  data: {
    ramalId: string;
    angleDeg: number;
    junctionIndex: number;
    point: number[];
    net: string;
    isTee?: boolean;
  },
): void {
  const eng = engine as CbsWithAlert;
  if (eng._onAccesorioModalCb) eng._onAccesorioModalCb(data);
}

/** ÚNICA decisión de una unión rci (Red Contra Incendio) ambigua: el visor abre el diálogo con
 *  las uniones posibles (etiquetas) y resuelve con engine.resolverTeeRci(indice). */
export function triggerTeeDecision(
  engine: EngineCallbacks | IPlanoEngineCore,
  data: { punto: number[]; opciones: string[] },
): void {
  const eng = engine as CbsWithAlert;
  if (eng._onTeeDecisionCb) eng._onTeeDecisionCb(data);
}
