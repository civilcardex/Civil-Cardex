import type { LabelBoxCorners } from '../shared/crossFloorGhostTypes.ts';

/** Un rectángulo en píxeles de pantalla, con su esquina superior izquierda: sirve para medir
 *  cuerpos de tubería, cajas de etiqueta y textos (el PDF de fondo ya es una imagen). */
interface CanvasBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Zona pintada en el plano (techo de un apartamento, área de drenaje, sector de gas (Gas)) con su
 *  superficie en metros cuadrados; alimenta los cálculos de caudal. */
export interface PlanoArea {
  id: string;
  pts: number[][];
  color: string;
  label: string;
  labelX: number;
  labelY: number;
  labelAngle: number;
  areaM2: number;
  net?: string;
  // Altura libre del sector (m) — módulo Rejillas de ventilación (NTC 3631).
  alturaM?: number;
  // Rectángulo de fuego definido a mano (red rci): se marca desde el menú contextual. Persiste
  // gratis con el área (precedente alturaM); el extractor RCI lo leería de doc.areas.
  esRectFuego?: boolean;
  // Igual que en PlanoRamal: etiqueta movida a mano (ver comentario allá).
  labelMoved?: boolean;
  _labelBox?: LabelBoxCorners;
  _polyBox?: CanvasBox;
}

/** Cota lineal: una medida (en metros) entre dos puntos del plano, con su etiqueta. */
export interface PlanoDimension {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  L: number;
  // Posición en el plano de la etiqueta, una vez que el usuario la arrastró fuera de la posición
  // automática (punto medio + desplazamiento). Indefinida hasta el primer arrastre.
  lblX?: number;
  lblY?: number;
  _labelPos?: { x: number; y: number };
}

/** Texto libre colocado sobre el plano. */
export interface PlanoTextAnnotation {
  id: string;
  x: number;
  y: number;
  text: string;
  fontMm: number;
  boxW: number;
  lblOffX: number;
  lblOffY: number;
  textAngle: number;
  _box?: CanvasBox;
}

/** Línea guía: trazo a mano alzada para marcar por dónde pasará la tubería; no cuenta en los
 *  cálculos ni sale en los informes (después se convierte en ramal). */
export interface PlanoGuideLine {
  id: string;
  net: string;
  pts: [number, number][];
  // MURO (red rci, ped. usuario): segmento de pared para la verificación de distancia de
  // ramales a muros (≤ S/2). Persiste gratis con la guía (PlanoPersistence strip no lo toca).
  esMuro?: boolean;
  _labelBox?: LabelBoxCorners;
}

/** Nivel del edificio: su nombre visible (P1, S1, Cubierta) y su cota de referencia npt (nivel de
 *  piso topográfico, o sea la altura sobre/bajo el suelo en metros). */
export interface PlanoLevel {
  label?: string;
  npt?: number;
  n?: string | number;
}

/** El área que se está delimitando ahora, todavía sin cerrar (los puntos y el color con que se
 *  pintará al confirmar). Ej: el polígono del sector de gas mientras arrastras el 3er vértice. */
export interface PlanoActiveArea {
  pts: number[][];
  color: string;
}

/** Par de coordenadas en UNIDADES DE PLANO (píxeles del PDF a scaleM 1) — la unidad de TODO el motor; el canvas la convierte con zoom/offX/offY. */
export interface Point {
  x: number;
  y: number;
}
