import type { LabelBoxCorners } from '../shared/crossFloorGhostTypes.ts';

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
  /** Ø RESUELTO por el cálculo cuando el elemento está en Auto (rci): solo para la etiqueta
   *  del plano («D=1¼″ (auto)»); lo inyecta la capa React — no es el diámetro digitado. */
  _dnAutoUsado?: string;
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

/** Lo que se le pone a una tubería nueva cuando el usuario no elige nada: el material, el diámetro
 *  y la pendiente que heredan las siguientes. Ej: material 'PVC-PR' -> RAF4 nace con él. */
export interface PlanoRamalDefaults {
  requiereMaterial?: boolean;
  material: string;
  diametro: string;
  pendiente: number;
}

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
