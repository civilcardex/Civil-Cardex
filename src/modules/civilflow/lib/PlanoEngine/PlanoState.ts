import type { LabelBoxCorners, CrossFloorGhost } from '../shared/crossFloorGhostTypes.ts';
export type { LabelBoxCorners, CrossFloorGhost } from '../shared/crossFloorGhostTypes.ts';
import { esNodoPuntual } from './nodeTypes.ts';
import type { TipoNodoPuntual } from './nodeTypes.ts';
export type { TipoNodoPuntual } from './nodeTypes.ts';

// Catálogo de redes + numeración: extraídos a planoNets/planoNumbering (desmonotilización).
// Re-exportados AQUÍ para que los ~60 consumidores y tests de PlanoState no cambien.
export {
  NETS,
  checkActiveNet,
  ensureActiveNet,
  initNetCounts,
  allocNetNumber,
  netsSnapLinked,
} from './planoNets.ts';
export type { PlanoNet, PlanoNetCounts } from './planoNets.ts';
export {
  uniqRamalId,
  allocTributaryNumber,
  nextFreeRamalId,
  relabelTribChain,
  rootTributarioLabel,
} from './planoNumbering.ts';

/** Un rectángulo en píxeles de pantalla, con su esquina superior izquierda: sirve para medir
 *  cuerpos de tubería, cajas de etiqueta y textos (el PDF de fondo ya es una imagen). */
interface CanvasBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * @deprecated Alias histórico: hoy todo nodo puntual (bajante, caja, gabinete…) está en
 * `engine.bajantes`. Prefiere los predicados de lista blanca de `nodeTypes.ts`
 * (`esVertical`, `esCaja`, `esGabinete`…); este solo dice «es un nodo puntual».
 */
export function isBajante(el: PlanoElement | null): el is PlanoBajante {
  return esNodoPuntual(el);
}
export function isRamal(el: PlanoElement | null): el is PlanoRamal {
  return el != null && 'pts' in el;
}
export function isTextAnnotation(el: PlanoElement | null): el is PlanoTextAnnotation {
  return el != null && '_box' in el;
}
export function isDimension(el: PlanoElement | null): el is PlanoDimension {
  return el != null && 'L' in el;
}
export function isArea(el: PlanoElement | null): el is PlanoArea {
  return el != null && '_polyBox' in el;
}

/** Un tramo de tubería (ramal) dibujado en el plano, con sus puntos, etiquetas y datos hidráulicos. */
export interface PlanoRamal {
  id: string;
  net: string;
  tipo: string;
  padre: string | null;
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
  bloqueado?: boolean;
  // Elemento creado por "Copiar elementos en pisos": movimiento bloqueado permanentemente en
  // el piso destino (no se arrastra cuerpo/extremos, ni el símbolo si es bajante); borrar y
  // editar propiedades siguen funcionando.
  copiaPiso?: boolean;
  accesorioInicio?: string;
  accesorioFin?: string;
  diametroInicio?: string;
  diametroFin?: string;
  aparatoInicio?: string;
  aparatoFin?: string;
  _labelBox?: LabelBoxCorners;
  _net?: string;
  diamPulg?: number;
  _tribReversed?: boolean;
  // Tributario creado desde LÍNEA GUÍA: sus dobleces internos no reciben glifos de accesorio
  // (detectAccesorioTrigger los salta) — los codos dibujados son parte del trazo de la guía.
  _sinAccMedInterior?: boolean;
  // Ramal de CANAL (orig. usuario): ramal de lluvia que el usuario dibuja saliendo de un canal
  // hacia un bajante. Un extremo nació dentro del rect del canal; el flujo es canal→bajante,
  // pendiente 2% y diámetro espejo del bajante asociado (recibeDeIds). Excluido de las tablas
  // de diseño ll (como lo estaba el conector automático que reemplaza) pero cuenta su
  // codo 90° baja (accesorioInicio) en el resumen de accesorios.
  esCanalId?: string | null;
  accMed?: Record<string, string>;
  caudal?: number;
  lvert?: string;
  // Solo lo lleva un ramal CREADO AUTOMÁTICAMENTE al dividir una unión T/Y
  // (autoSplitJunctionAndSumFlow en PlanoEngineDrawing.ts) — guarda los ids de los dos ramales
  // que se juntan en él. Lo leen waterNetworkRows.ts / WaterNetworkDesign.tsx para forzar que el
  // total de UC de ESTE ramal sea la suma de esos dos, sin importar hacia qué lado corra el árbol
  // dirigido general por este punto (ese árbol se orienta hacia la fuente real de toda la red,
  // y en una unión local arbitraria puede correr en cualquier dirección).
  mergesFrom?: [string, string];
  // Ramal FINAL DE DERIVACIÓN (red rci): un extremo toca la derivación de un montante rci y el
  // otro llega a la red (se marca desde el menú contextual o el panel). El extractor RCI exporta
  // su fila SIEMPRE, fluya o no, garantizando 1 codo 90° y 1 tee; el renderer pinta sus dos
  // glifos provisionales (detector de flujo + válvula mariposa) a 1/3 y 2/3 del trazo.
  ramalFinalDerivacion?: boolean;
  // Círculos guía de radio S OCULTOS en este ramal (rci): se alterna desde el menú contextual o
  // el panel y viaja a la BD (cf_planos_ramales.circulos_ocultos). APAGADOS por defecto:
  // ausente/true = ocultos; solo false explícito (usuario mostró) se pintan.
  circulosOcultos?: boolean;
  // Posición ARRASTRADA de las etiquetas de extremo (Inicio/Fin) del ramal rci (Red Contra
  // Incendio), en coordenadas del PLANO (igual que sifonLabelIni/Fin). Ausente = desplazamiento
  // automático junto al extremo.
  extremosEtiquetas?: Partial<Record<'ini' | 'fin', [number, number]>>;
  _etiquetaBoxIni?: LabelBoxCorners;
  _etiquetaBoxFin?: LabelBoxCorners;
  // Solo para el viaje de ida/vuelta a la base de datos: aparato-id -> cantidad, el mismo dato
  // que FixturesPanel.tsx guarda en APARATOS_BY_TRAMO_KEY (localStorage) para este ramal. El
  // motor NO lo lee — se adjunta aquí solo para que storageService.ts lo lleve hacia/desde la
  // columna `fixtures` de la BD; el mapa de localStorage sigue siendo la fuente de verdad que la
  // interfaz lee/escribe durante la sesión.
  fixtures?: Record<string, number>;
  // Igual que `fixtures`: solo para el viaje ida/vuelta a la base de datos. Accesorios
  // hidrosanitarios ({ accesorios, Lh }) y de gas (aparato-id -> cantidad) que
  // FixturesPanel/GasDesign guardan en HYDRO_DATA_STORAGE_KEY / GAS_ACC_KEY (localStorage).
  // El motor NO los lee — storageService.ts los lleva hacia/desde `hydro_accesorios` /
  // `gas_accesorios` de planos_ramales.
  hydroAcc?: { accesorios: Record<string, number>; Lh: number };
  gasAcc?: Record<string, number>;
  // Posición en el plano de la etiqueta "S D=..." de un sifón, una vez que el usuario la arrastró
  // fuera de su posición calculada por defecto (renderRamales.ts). Indefinido = usar la posición
  // por defecto.
  sifonLabelIni?: [number, number];
  sifonLabelFin?: [number, number];
  _sifonLabelBoxIni?: LabelBoxCorners;
  _sifonLabelBoxFin?: LabelBoxCorners;
  // Etiqueta: controles de visibilidad (ítem 1)
  showLength?: boolean;
  showName?: boolean;
  showGuide?: boolean;
  showFlowDir?: boolean;
  showMatDiamPend?: boolean;
  // Etiqueta movida a mano por el usuario (lblDrag). El auto-orden de etiquetas solo reubica
  // las que nunca se movieron; las manuales quedan intactas y actúan como obstáculos fijos.
  labelMoved?: boolean;
  // Identidad de una yee doble (ítem 2): posiciones de los dos vértices que forman el par
  // (`[[x1,y1],[x2,y2]]`). Se registra al DETECTAR la yee doble en networkSanitary.ts y se
  // persiste vía el sync, de modo que el símbolo sobrevive al borrado de uno de los brazos
  // laterales — el renderer lo dibuja mientras la identidad exista, aunque un lado quede sin
  // trazo conectado. Se limpia solo cuando se elimina el tronco o el accesorio.
  yeeDobleAt?: number[][];
}

/** Base común de todo nodo puntual del plano (bajantes, cajas, gabinetes, equipos):
 *  solo los campos que TODAS las variantes comparten. Los exclusivos viven en cada
 *  variante (`BajanteVertical`, `MontantePlano`, `CajaRegistro`, `GabineteRci`,
 *  `CanalLluvias`, `BombaCaja`, `ContadorEquipo`, `CalentadorEquipo`,
 *  `RedPublicaEquipo`) y `PlanoBajante` es la unión discriminada de ellas. */
export interface PlanoNodoBase {
  id: string;
  material?: string;
  net: string;
  /** Variante del nodo puntual (ver `nodeTypes.ts`): la unión discriminada estricta por
   *  variante llega en la Fase 3; aquí ya se tipa el discriminador. */
  tipo: TipoNodoPuntual;
  code: string;
  // Elemento creado por "Copiar elementos entre pisos": movimiento bloqueado permanentemente
  // (ver comentario en PlanoRamal.copiaPiso).
  copiaPiso?: boolean;
  // Origen de la copia (plano + id de origen): permite reconocer y retirar los fantasmas
  // entre pisos que proyectaban ESTE bajante antes de que la copia lo materializara aquí.
  copiadoDePlan?: string;
  copiadoDeId?: string;
  x: number;
  y: number;
  pisoBase: string;
  pisoCima: string;
  nptBase: number;
  nptCima: number;
  hVert: number;
  dNominal: string;
  recibeDeIds: string[];
  alimentaIds: string[];
  /** Manuales por checkbox (la poda los respeta sin respaldo geometrico). */
  asocManual?: string[];
  descargaEnId: string | null;
  /** UD (Unidades de Desague) por aparato que viajan a la BD del piso. */
  fixtures?: Record<string, number>;
  /** Origen visto desde el destino (solo ayuda visual; el enlace vive arriba). */
  origenId?: string | null;
  /** Herencia UD (Unidades de Desague) por destino (resta la previa y aplica la nueva). */
  ucAplicado?: Record<string, Record<string, number>>;
  /** Libro gemelo de `ucAplicado` para los accesorios hidro heredados (misma clave). */
  ucAplicadoHidro?: Record<string, Record<string, number>>;
  ucAcum: number;
  ucExtra: number;
  area_m2: number;
  desplazamientos: Record<string, { dx: number; dy: number; Ldesvio?: string | null }>;
  lblOffX: number;
  lblOffY: number;
  labelAngle: number;
  labelX: number;
  labelY: number;
  direccion?: 'sube' | 'baja' | 'continua' | 'mantiene';
  aparato?: string;
  // Igual que en PlanoRamal: etiqueta movida a mano (ver comentario allá).
  labelMoved?: boolean;
  totalL?: number;
  pendiente?: number;
  piso?: string;
  _circ?: { x: number; y: number; r: number };
  _ghost?: { x: number; y: number; r: number };
  _ghostLabelBox?: LabelBoxCorners;
  _labelBox?: LabelBoxCorners;
  ghostData?: Record<
    string,
    {
      dNominal?: string;
      direccion?: 'sube' | 'baja' | 'continua' | 'mantiene';
      labelX?: number;
      labelY?: number;
    }
  >;
  isFantasma?: boolean;
  diamPulg?: number;
  diametro?: string;
}

/** Bajante vertical san/ll/vent: recoge y baja entre pisos. */
export interface BajanteVertical extends PlanoNodoBase {
  tipo: 'bajante';
  /** Relación de llenado R del bajante (7/24 o 1/4). */
  bajR?: number;
  /** Canal ll (Lluvias) que contiene al bajante (se fija al crear o arrastrar). */
  canalId?: string | null;
  /** BAJANTE ligado a una bomba de piso inferior: "<planId>|<bombaId>". Campo dedicado —
   *  descargaEnId/origenId dispararían la herencia hacia ABAJO (invertida para bombas). */
  bombaEnId?: string | null;
}

/** Montante (presión gas/af/ac/rci): tubería vertical que sube entre pisos. */
export interface MontantePlano extends PlanoNodoBase {
  tipo: 'montante';
  /** Relación de llenado R del montante (7/24 o 1/4): el panel y el menú la editan también
   *  en montantes — sin campo propio, el valor se perdía en el viaje a la BD. */
  bajR?: number;
  /** Montante rci: altura de derivación (m sobre npt (nivel de piso topográfico)),
   *  default 2.5 (NFPA); la extracción rci la consume — el motor SOLO la guarda. */
  altDeriv?: number;
}

/** Caja de registro san/ll (CAN/CALL): punto de unión de varias tuberías antes de bajar. */
export interface CajaRegistro extends PlanoNodoBase {
  tipo: 'caja_san' | 'caja_ll';
}

/** Gabinete rci (Red Contra Incendio): salida de manguera GABn en un piso. */
export interface GabineteRci extends PlanoNodoBase {
  tipo: 'gabinete';
  /** Código del montante que lo alimenta (ej: 'MRCI1'). */
  montante?: string;
}

/** Canal recolector ll (Lluvias): marco rectangular que recoge aguas lluvias. */
export interface CanalLluvias extends PlanoNodoBase {
  tipo: 'canal';
  /** Seccion del canal ll en cm (origen del marco, base corta y altura a iso). */
  base?: number;
  altura?: number;
  /** Tamaño del lado LARGO del canal en planta (cm) — el eje que recorre el canal. */
  longitud?: number;
  /** Eje largo del canal en grados (0 es +X; ausente es 0 legacy). */
  angulo?: number;
  /** Caja del canal en px (AABB del marco; el hit fino usa el OBB). */
  _canalBox?: { x: number; y: number; w: number; h: number };
  /** Flujo del canal segun arrastre (esquina 1 a 2, pinta la flecha centrada). */
  _canalFlowDir?: 'derecha' | 'izquierda' | 'abajo' | 'arriba';
  /** Canal manual fuera de su rectangulo (linea simple entre ambos, sin canalId). */
  bajanteExternoId?: string | null;
}

/** Bomba de piso originada en una caja (una bomba por caja). */
export interface BombaCaja extends PlanoNodoBase {
  tipo: 'bomba';
  /** Id de la caja que la originó. */
  cajaOrigenId?: string | null;
}

/** Contador de red pública (acometida). */
export interface ContadorEquipo extends PlanoNodoBase {
  tipo: 'contador';
  /** Diámetro de la acometida del contador. */
  acoDiam?: string;
}

/** Calentador de agua a gas. */
export interface CalentadorEquipo extends PlanoNodoBase {
  tipo: 'calentador';
  /** Diámetro de conexión del calentador: comparte la columna `aco_diam` con el contador. */
  acoDiam?: string;
  capacidad?: string;
  /** Simultaneidad del calentador en % (sobrevive recarga y cambio de equipo). */
  factorSim?: number;
}

/** Red pública (acometida de la empresa de servicios). */
export interface RedPublicaEquipo extends PlanoNodoBase {
  tipo: 'red_publica';
}

/** Nodo puntual del plano: misma colección y tabla BD, reglas por variante. */
export type PlanoBajante =
  | BajanteVertical
  | MontantePlano
  | CajaRegistro
  | GabineteRci
  | CanalLluvias
  | BombaCaja
  | ContadorEquipo
  | CalentadorEquipo
  | RedPublicaEquipo;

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

/** Todos los tipos de elemento que el motor puede dibujar y seleccionar. */
export type PlanoElement =
  PlanoRamal | PlanoBajante | PlanoArea | PlanoTextAnnotation | PlanoDimension | PlanoGuideLine;

// Borradores de dibujo en curso (ramal/área a medias y defaults de tubería nueva):
/** La tubería que se está dibujando ahora mismo, todavía sin confirmar: sus puntos y la longitud
 *  que lleva. Mientras exista, un clic añade un punto y Enter la guarda como ramal.
 *  Ej: RAF3 con 2 pts -> al Enter, finishRamal la convierte en PlanoRamal. */
export interface PlanoActiveRamal {
  id?: string;
  net: string;
  tipo: string;
  padre: string | null;
  pts: number[][];
  totalL: number;
}

/** El área que se está delimitando ahora, todavía sin cerrar (los puntos y el color con que se
 *  pintará al confirmar). Ej: el polígono del sector de gas mientras arrastras el 3er vértice. */
export interface PlanoActiveArea {
  pts: number[][];
  color: string;
}

/** Lo que se le pone a una tubería nueva cuando el usuario no elige nada: el material, el diámetro
 *  y la pendiente que heredan las siguientes. Ej: material 'PVC-PR' -> RAF4 nace con él. */
export interface PlanoRamalDefaults {
  requiereMaterial?: boolean;
  material: string;
  diametro: string;
  pendiente: number;
}

/** Foto de la posición original de cada elemento de un arrastre en grupo: sin ella, mover un
 *  conjunto a la vez deformaría las tuberías. Ej: se guardan los puntos de cada ramal al empezar
 *  el arrastre y se comparan en cada movimiento para saber cuánto se han desplazado. */
export type MultiDragOrigData = Record<
  string,
  {
    type: 'ramal' | 'bajante' | 'text' | 'guide' | 'area' | 'dim';
    origPts?: number[][];
    origLabelX?: number;
    origLabelY?: number;
    origLabelAngle?: number;
    origX?: number;
    origY?: number;
  }
>;

/** Un emparejamiento posible de una unión rci (Red Contra Incendio) ambigua: partir el tronco
 *  en el punto y unirlo a la rama. Ej: el tronco cruza dos ramales colineales → 2 candidatos. */
export interface TeeRciCandidato {
  /** Trazo que aterriza en la unión (su extremo o su cuerpo cruza el punto). */
  ramaId: string;
  /** Trazo a PARTIR en el punto (el cuerpo colineal que se divide en dos piezas). */
  troncoId: string;
  /** Punto de la unión (px del plano, tolerancia de dibujo 0,5). */
  punto: number[];
  /** Vértice interior del tronco en la unión (null = corte dentro de un segmento). */
  vertice: number | null;
  /** Índice del segmento del tronco que contiene la unión. */
  segmento: number;
  /** Etiqueta legible para el diálogo ("RRCI1 + RRCI2"). */
  etiqueta: string;
}

/** Unión rci ambigua esperando la decisión del usuario (una sola por cierre de trazo). */
export interface TeeRciPendiente {
  /** Punto resaltado en el plano hasta resolver. */
  punto: number[];
  /** Trazo recién terminado que originó la unión ambigua. */
  ramalId: string;
  /** Uniones posibles, en el orden en que el diálogo las ofrece. */
  candidatos: TeeRciCandidato[];
}

/** Todo lo que el motor de dibujo sabe de un momento a otro: qué hay en el plano (ramales,
 *  bajantes, áreas...), cómo se ve (zoom, escala scaleM (escala metros por pixel), red activa) y
 *  qué gesto está en curso (arrastre, cota a medias...). Es la "foto" que leen los handlers. */
export interface IPlanoEngineCore {
  /** Silencia el historial para que muchos cambios seguidos cuenten como UN solo Ctrl+Z. */
  pauseHistory?: () => void;
  /** Vuelve a activar el historial tras pausarlo (debe llamarse junto a pauseHistory). */
  resumeHistory?: () => void;
  dims: PlanoDimension[];
  textAnnots: PlanoTextAnnotation[];
  areas: PlanoArea[];
  ramales: PlanoRamal[];
  bajantes: PlanoBajante[];
  crossFloorGhosts: CrossFloorGhost[];
  guideLines: PlanoGuideLine[];
  _guideStart: { x: number; y: number } | null;
  // Ítem 2 (guías multisegmento): vértices acumulados de la guía en construcción (el último
  // coincide con _guideStart). Se commitea a guideLines con doble-click/Esc/cambio de
  // herramienta; null cuando no hay trazo en curso.
  _guidePts: [number, number][] | null;
  activeRamal: PlanoActiveRamal | null;
  activeArea: PlanoActiveArea | null;
  selId: string | null;
  selectedGhostId: string | null;
  _isGhostSel: boolean;
  // Traza DEV del flujo de selección (handleSelectDown/selectAt) — imprime _onDownHandler.
  _debugSel?: { x: number; y: number; notes: string[]; final: string | null } | null;
  _yeeFlashKey: string | null;
  /** Unión rci (Red Contra Incendio) ambigua pendiente de la decisión del usuario: el punto se
   *  resalta en el plano (renderJunctions) hasta que resolverTeeRci la resuelva o la cancele. */
  _teeRciPendiente: TeeRciPendiente | null;
  _hiddenNets: Set<string>;
  _lockedNets: Set<string>;
  activeNetworks: Set<string> | undefined;
  activeNet: string;
  mouseX: number;
  mouseY: number;
  /** Último clic/toque sobre el lienzo (coords internas del motor): con él el botón
   *  «Opciones» de las tablets reproduce el clic derecho en ese mismo punto. */
  _lastDown?: { x: number; y: number } | null;
  zoom: number;
  offX: number;
  offY: number;
  /** Factor multiplicador del grosor de TODAS las líneas del dibujo (slider de la barra de
   *  redes; 1 = grosor base, persistido por plano en cf_planos.line_width). */
  lineWidthScale: number;
  snapMode: boolean;
  gridMode: boolean;
  tool: string;
  tipoTramo: string;
  scaleM: number;
  definedScaleM: number;
  /** Distancia máxima muro–rociador (m) que el visor pasa al motor por piso.
   *  Ej.: 1,7 m activa el chequeo; null indica que falta S (separación entre rociadores). */
  dmuroRci?: number | null;
  /** Separación S (m) del piso activo: dibuja los círculos guía de radio S alrededor de cada
   *  rociador estándar. null = sin S (no se pintan y el aviso de muro queda pendiente). */
  sRci?: number | null;
  canv: HTMLCanvasElement;
  cw: HTMLElement;
  dpr: number;
  pageW: number;
  pageH: number;
  panX: number;
  panY: number;
  panX0: number;
  panY0: number;
  panning: boolean;
  padreTributario: string | null;
  nivelActual: PlanoLevel | null;
  // Transitorio: se fija justo después de que el primer punto de un ramal de ventilación nuevo se
  // pega a un vértice de sanitaria (unión de codo reventilado) — fuerza la dirección del PRIMER
  // segmento a coincidir con la dirección local del ramal sanitario en ese punto, en vez del snap
  // genérico de 45°. Se limpia una vez colocado ese primer segmento.
  _ventFirstSegDir?: { x: number; y: number } | null;
  _dimStart: { x: number; y: number } | null;
  // Estado de la primera esquina para la herramienta de arrastre de rectángulo del canal — mismo
  // patrón de "clic-mueve-clic" (rubber-band) que _dimStart/_guideStart.
  _canalStart: { x: number; y: number } | null;
  // Eje fijado del canal (fase de ancho, 3er clic): p1→p2 es el eje ya confirmado con el
  // 2º clic — para TODA orientación (horizontal/vertical incluidas, orig. usuario); el 3er
  // clic define el ancho por distancia perpendicular. Se limpia al cambiar de herramienta
  // o con Escape, igual que _canalStart.
  _canalEje: { x1: number; y1: number; x2: number; y2: number } | null;
  // Estado transitorio de cada arrastre (se fija en handleMouseDown, se consume en
  // handleDragUp/handleDragMove; siempre vuelve a null al terminar el arrastre).
  _bajDragBackupXY?: { x: number; y: number; labelX?: number; labelY?: number } | null;
  _bajDragBackupPts?: Record<string, number[][]> | null;
  _lblDragIsParent?: boolean;
  _dragBackupPts?: number[][] | null;
  /** accMed capturado al iniciar el arrastre de un vértice con accesorio: el MOVE reordena
   *  el vértice (remap de claves accMed${k} por índice) y este backup restaura si el UP
   *  rechaza (S de rociadores). Fuente ESTABLE del remap en cada frame. */
  _dragBackupAccMed?: Record<string, string> | null;
  _dragLinkedBackupPts?: Record<string, number[][]> | null;
  _netCounts: Record<string, import('./planoNets.ts').PlanoNetCounts>;
  _ramalDefaults: PlanoRamalDefaults | null;
  _dirty: boolean;
  /** Input congelado (cambio de piso en vuelo): mousedown no dibuja ni arrastra. */
  _frozen?: boolean;
  /** Acceso de solo lectura (H-03): el motor solo permite mirar (paneo); teclas y clics de
   *  edición se ignoran aunque alguna herramienta de dibujo quedara activa. */
  _soloLectura?: boolean;
  _onRequestTextCb: ((x: number, y: number, cb: (text: string) => void) => void) | null;
  _loadedPlanId: string | number | null;
  planId?: string | number;
  _onDirtyCb: (() => void) | null;
  _lastMouseCvs: { x: number; y: number };
  // Punto (en coords de canvas) donde el usuario hizo clic para seleccionar el ramal actual —
  // usado por el atajo Suprimir para recortar el extremo CERCA DEL CLIC DE SELECCIÓN, no el que
  // queda cerca del cursor al momento de pulsar la tecla (que puede estar en otro lado del plano).
  _selPointCvs?: { x: number; y: number };
  _snapToSegment(
    x: number,
    y: number,
    pts: number[][],
    threshold?: number,
  ): { x: number; y: number } | null;
  nptLevels: PlanoLevel[];
  ghostDrag: { id: string; startX: number; startY: number; baseDx: number; baseDy: number } | null;
  lblDrag: {
    id: string;
    offX: number;
    offY: number;
    slot?: 'ini' | 'fin';
    /** true = etiqueta de EXTREMO (Inicio/Fin dibujada en la punta del ramal), no sifón. */
    extremo?: boolean;
  } | null;
  txtDrag: { id: string; startX: number; startY: number; origX: number; origY: number } | null;
  dimLblDrag: { id: string; offX: number; offY: number } | null;
  txtResize: {
    id: string;
    corner: 'tl' | 'tr' | 'bl' | 'br';
    anchorX: number;
    anchorY: number;
    startDist: number;
    origFontMm: number;
    origBoxWpx: number;
  } | null;
  bajDrag: { id: string; offX: number; offY: number } | null;
  // Redimensionado del rectángulo de un canal por sus manijas de esquina — la esquina
  // opuesta queda fija en el MARCO LOCAL del inicio del gesto (anchorLX/LY + origen oX/oY y
  // ángulo ang en radianes): así el resize funciona también en diagonal. Las dims se
  // recalculan en vivo desde el cursor y normalizarCanal re-ancla si el marco se invierte.
  canalResizeDrag: {
    id: string;
    corner: 'tl' | 'tr' | 'bl' | 'br';
    anchorLX: number;
    anchorLY: number;
    oX: number;
    oY: number;
    ang: number;
  } | null;
  ptDrag: {
    id: string;
    ptIdx: number;
    slideConstraint?: { otherId: string; segmentIdx: number };
    accMedSlide?: { ax: number; ay: number; bx: number; by: number };
    /** Holgura del agarre (m): el clic cerca del vértice no lo hace saltar al cursor. */
    offX?: number;
    offY?: number;
    linkedPts?: { id: string; ptIdx: number }[];
  } | null;
  areaDrag: { id: string; startX: number; startY: number } | null;
  /** PUNTO 5: arrastre de un VÉRTICE del área seleccionada (redimensionar por esquinas). */
  areaPtDrag: { id: string; idx: number; offX: number; offY: number } | null;
  /** PUNTO (orig. usuario): área candidata al presionar dentro de ella — si hay arrastre
   *  se convierte en marquee; si no lo hay (click simple) se selecciona. */
  _areaClickCandidate: string | null;
  /** PUNTO 3: extremo PREVIADO (con snap aplicado) de la cota en curso — el preview dibuja
   *  exactamente lo que aterrizará al hacer clic. */
  _dimPreviewPt: { x: number; y: number } | null;
  dimDrag: { id: string; startX: number; startY: number } | null;
  ramalDrag: {
    id: string;
    startX: number;
    startY: number;
    origPts: [number, number][];
    origLabelX?: number;
    origLabelY?: number;
    connBaj?: {
      id: string;
      origX: number;
      origY: number;
      origLblX: number;
      origLblY: number;
      atIdx: number;
    }[];
    connRamales?: {
      id: string;
      origPts: [number, number][];
      origLabelX?: number;
      origLabelY?: number;
    }[];
    segIdx?: number;
  } | null;
  multiSel: string[];
  multiDrag: { startX: number; startY: number; origData: MultiDragOrigData } | null;
  guideDrag: {
    id: string;
    startX: number;
    startY: number;
    origPts: [number, number][];
    // ponytail: índice del vértice tomado → estirar/encoger; undefined → arrastre de cuerpo.
    // Ítem 2: cualquier vértice de la guía (no solo 0|1).
    endIdx?: number;
  } | null;
  marqueeRect: { x1: number; y1: number; x2: number; y2: number } | null;
  MM: {
    lblName: number;
    lblInfo: number;
    lblCode: number;
    flowEmoji: number;
    coord: number;
  };
  readonly labelScaleM: number;

  setTool(t: string): void;
  finishRamal(): boolean;
  finishArea(): void;
  cancelRamal(): void;
  cancelArea(): void;
  undoLast(): void;
  redoLast(): void;
  toCvs(px: number, py: number): { x: number; y: number };
  toPlane(cx: number, cy: number): { x: number; y: number };
  mm2cvs(mm: number): number;
  pxToM(px: number): number;
  realMmToCanvasPx(realRadiusMm: number): number;
  cmToCanvasPx(cm: number): number;
  cmToPlanePx(cm: number): number;
  snapAngle(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    net?: string,
    tipo?: string,
  ): { x: number; y: number };
  snapToExisting(
    x: number,
    y: number,
    net?: string,
    tipo?: string,
    permitirBajantesLlenos?: boolean,
  ): { x: number; y: number } | null;
  snapPreviewToPadre(x: number, y: number): { x: number; y: number } | null;
  getBajantesFantasma(): PlanoBajante[];
  render(): void;
  scheduleRender(): void;
  _emitSelect(el: unknown): void;
  _emitStatus(msg: string): void;
  _emitDelete(ids: string[]): void;
  _markDirty(): void;
  _statusMsg(): string;
  _renumberRamales(netId: string): void;
  _renumberBajantes(netId: string): void;
  _renumberMontantes(): void;
  _renumberAreas(): void;
  updateElementById(id: string, fields: Record<string, unknown>): void;
  selectAt(cx: number, cy: number): void;
  getSelected():
    | PlanoRamal
    | PlanoBajante
    | PlanoTextAnnotation
    | PlanoArea
    | PlanoDimension
    | PlanoGuideLine
    | null;
  deleteSelected(ids?: string[], opts?: { noMerge?: boolean }): void;
  setActiveNet(id: string): void;
  triggerAlert(title: string, msg: string): void;
  triggerAccesorioModal(data: {
    ramalId: string;
    angleDeg: number;
    junctionIndex: number;
    point: number[];
    net: string;
    isTee?: boolean;
  }): void;
  /** Pide al visor la ÚNICA decisión de una unión rci (Red Contra Incendio) ambigua
   *  (diálogo con las uniones posibles + no conectar). */
  triggerTeeDecision(data: { punto: number[]; opciones: string[] }): void;
  /** Aplica la decisión del usuario sobre la unión pendiente: índice del emparejamiento
   *  elegido (orden de `opciones` del diálogo), -1 = no conectar. */
  resolverTeeRci(indice: number): void;
}

// ── Tipos de la clase PlanoEngine movidos aquí (Oleada 1.6 — la clase no se divide) ──

/** Los dos tipos de tubería que se dibujan a mano: un ramal principal o un tributario (la
 *  ramalito que cuelga de otro y desemboca en él). */
export type TramoType = 'ramal' | 'tributario';

/** Par de coordenadas en UNIDADES DE PLANO (píxeles del PDF a scaleM 1) — la unidad de TODO el motor; el canvas la convierte con zoom/offX/offY. */
export interface Point {
  x: number;
  y: number;
}

/** El usuario pinchó/seleccionó un elemento (o null al deseleccionar) → el panel derecho muestra su grilla. */
export type SelectCallback = (el: Record<string, unknown> | null) => void;
/** Mensaje efímero de estado para la barra del visor (ej: 'Sin salida' al validar un ramal). */
export type StatusCallback = (msg: string) => void;
/** Notificación genérica de datos actualizados (p. ej. conteos de aparatos del panel). */
export type UpdateCallback = (data: unknown) => void;
/** Avisa que el dibujo cambió y hay que guardarlo. */
export type DirtyCallback = () => void;

/** Una fila de las tablas de diseño (agua, sanitaria, lluvias, gas): lo que la tabla necesita del
 *  elemento, no el elemento entero. Ej: RAF1 | desde el contador | hasta BAN1 | 12.4 m. */
export interface ElementItem {
  type: string;
  id: string;
  label: string;
  totalL: number;
  segs: number;
  piso: string;
  tipo: string;
  padre?: string | null;
  pendiente?: number;
  diametro?: string;
}
