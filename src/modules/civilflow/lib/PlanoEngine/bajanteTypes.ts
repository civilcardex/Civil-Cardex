import type { LabelBoxCorners } from '../shared/crossFloorGhostTypes.ts';
import type { TipoNodoPuntual } from './nodeTypes.ts';

/** Base común de todo nodo puntual (bajantes, cajas, gabinetes, equipos): solo los campos que TODAS las variantes comparten; los exclusivos viven en cada variante y PlanoBajante es la unión discriminada de ellas. */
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
