/**
 * Tipos de entrada del motor RCI (Red Contra Incendio): escalares editables (NumIn: numero o
 * ""), filas de tuberia (TuberiaRow), red por piso (Red) y el estado completo (RciState).
 * types.ts reexporta todo; este modulo solo importa tipos de tables.ts.
 */
import type { EspAcc } from './tables';

/** Campo de entrada tal como lo maneja el HTML: número o "" (vacío). num() lo resuelve. */
export type NumIn = number | string;

/** Una fila de tubería, sirviendo tanto para el estado (ramales/tramos/cuarto) como para las
 *  filas que construye el cálculo (brazos de ramal, ruta de gabinetes). Las columnas de
 *  accesorios estándar (c45…ret) están en el orden de FIT/LEQ de tables.ts. */
export interface TuberiaRow {
  ni?: string;
  nf?: string;
  nombre?: string;
  mat?: string;
  dn?: string;
  L?: NumIn;
  c45?: NumIn;
  c90?: NumIn;
  clr?: NumIn;
  tee?: NumIn;
  mar?: NumIn;
  comp?: NumIn;
  ret?: NumIn;
  esp?: string;
  leqOtros?: NumIn;
  /** Leq (Longitud Equivalente) manual del tramo (m): SUSTITUYE el total automático; 0 explícito
   *  válido y distinto de undefined/null/'' (auto). Las pérdidas directas dp (psi) van aparte. */
  leqManual?: NumIn | null;
  /** Identidad física estable de un tramo SINTÉTICO de la ruta de gabinetes (claveTramoRuta):
   *  liga el ajuste ajustesLeqRuta al tramo entre dos nudos, nunca a un índice de fila visible. */
  rutaId?: string;
  /** Modo del Ø en la ruta de gabinetes: 'auto' o el Ø manual de la sección del piso (lo que
   *  muestra el desplegable); `dn` sigue siendo el Ø EFECTIVO del cálculo. */
  dnNominal?: string;
  /** true solo en filas verticales válidas de la ruta de gabinetes (las consume la siamesa/residual). */
  vertGab?: boolean;
  zi?: NumIn;
  zf?: NumIn;
  /* Solo ramales: geometría y rociadores */
  dib?: NumIn;
  /** Rociadores del trazo que FLUYEN (excluye NF) — origen de fl cuando fluyen=los dibujados. */
  fluDib?: NumIn;
  fluyen?: NumIn;
  S?: NumIn;
  Lr?: NumIn;
  brazo?: NumIn;
  zr?: NumIn;
  zc?: NumIn;
  con?: string;
  /** Texto visible del extremo de dibujo; no es la clave hidráulica del nudo. */
  finDibujo?: string;
  iniDibujo?: string;
  /* Geometría REAL del dibujo (ped. usuario 2026-11-20): posición de arco (m) de cada
   *  rociador que fluye medida desde la punta remota del ramal y del punto de conexión.
   *  calcRamal usa estos tramos reales entre rociadores; ausentes = fallback a S/brazo. */
  posDib?: number[];
  posConDib?: number;
  /** Tipo de rociador del ramal (v1.7.80): Colgante (default) | Montante | Oculto |
   *  'Colgante seco'. No cambia el cálculo; en sistema seco se exige montante/colgante seco. */
  troc?: string;
  /** Ramal FINAL DE DERIVACIÓN (RCI = Red Contra Incendio): su extremo toca un montante y el
   *  otro llega a la red. La tabla lo distingue para mostrar su aviso de derivación; el
   *  extractor garantizó en la fila al menos 1 codo 90° y 1 tee (con o sin dibujo). */
  derivFinal?: boolean;
  /** Accesorios DIGITADOS a mano en el modal Accesorios (ped. usuario): con true, los conteos
   *  c45/c90/clr/tee de la fila ganan sobre los del dibujo al re-extraer/mezclar. */
  accManual?: boolean | string;
  /** Sección entre intersecciones fuera de la red principal (sin camino a la derivación):
   *  se exporta a la tabla de Tramos con su longitud del dibujo, pero computeRed no la
   *  cablea al árbol (queda sin cálculo hidráulico). */
  sinConexion?: boolean;
  /** Nudo aguas arriba de una sección que también tiene rociadores propios. */
  nudoEntrada?: string;
  roc?: boolean;
  k?: NumIn;
  /* Solo rutas de alimentación: aportes de ramales equilibrados o caudales fijos */
  ramal?: string;
  nRamal?: NumIn;
  _extra?: { ramal: string; n: number } | null;
  indiv?: boolean;
  qFijo?: NumIn;
  /* Solo gabinetes */
  salida?: boolean;
  qExtra?: number;
  [k: string]: unknown;
}

/** Identificación del proyecto (pestaña «Datos del proyecto»): nombre, país/ciudad, diseñador
 *  y revisión. Ej: {proyecto:'Edificio Eureka', pais:'Colombia', revision:'B'}. */
interface RciMeta {
  proyecto: string;
  pais: string;
  ciudad: string;
  disenador: string;
  revision: string;
}

/** Normativa local (pestaña «Normativa local»): qué exige el código local del país —
 *  rociadores, salidas de manguera, adopción nacional, norma eléctrica y requisitos sísmicos
 *  (zona, factor Cp, losa restringida). Ej: exigeSP='Sí' con refSP='Cap. 9 del código local'
 *  obliga a calcular el montante NFPA 14. */
export interface RciLocal {
  codLocal: string;
  ocupLocal: string;
  exigeRoc: string;
  refRoc: string;
  exigeSP: string;
  refSP: string;
  adopNac: string;
  normElec: string;
  reqSismo: string;
  normSis: string;
  parSismo: string;
  zonaSis: string;
  cp: string;
  losaRestr: string;
}

/** Clasificación y riesgo (NFPA 13 cap. 4): riesgo (leve/ordinario/extra), sistema
 *  (Húmedo/Seco), geometría del techo (altura, construcción, pendiente, ocultos combustibles)
 *  y rociador de respuesta rápida (qr). Ej: riesgo='Riesgo leve' + sistema='Seco' suma 30 %
 *  al área de diseño y baja el C de Hazen-Williams a 100. */
export interface RciClas {
  almacen: string;
  arrumeH: NumIn;
  zonasAlmacenamiento?: ZonaAlmacenamientoRci[];
  riesgo: string;
  sistema: string;
  qr: string;
  htecho: NumIn;
  constr: string;
  techoIncl: string;
  ocultoComb: string;
}

/** Ficha parcial de un sector: ej. «Bodega» vinculada al identificador estable del piso. */
export interface ZonaAlmacenamientoRci {
  id: string;
  piso: string;
  /** Identidad de la ficha base; una ficha personalizada conserva su versión local. */
  zonaBaseId?: string;
  personalizada?: boolean;
  nombre: string;
  tipo?: string;
  mercancia?: string;
  disposicion?: string;
  repisa?: string;
  embalaje?: string;
  /** Estiba (antes «palé»): material de la base de transporte. Ej: 'Madera'. */
  estiba?: string;
  /** Formato ANTERIOR de `estiba` (fichas viejas en BD). Solo se lee al cargar: se traduce
   *  y se elimina (normalizarZonaAlmacenamiento). Ej: 'Sin palé' → estiba 'Sin estiba'. */
  pale?: string;
  expansion?: string;
  encapsulado?: string;
  detalle?: string;
  arrume?: string;
  techo?: string;
  recinto?: string;
  area?: string;
  pila?: string;
  separacion?: string;
  unaPila?: string;
}

/** Datos del rociador de la tipología activa: K (factor K, gpm/psi½), Pmin (presión mínima en
 *  el rociador más remoto, psi), S y L (separación entre rociadores y entre ramales, m) y
 *  Dmuro (distancia al muro, m). Ej: K=5.6 con Pmin=7 calcula Q = K·√P ≈ 14.8 gpm. */
export interface RciRoc {
  K: NumIn;
  Pmin: NumIn;
  S: NumIn;
  L: NumIn;
  Dmuro: NumIn;
}

/** Límites de la red de tubería: Vmax (velocidad máxima, m/s) y Pcomp (presión que exigen los
 *  componentes, psi — donde exige válvula reductora VRP). Ej: Vmax=6 marca «NO CUMPLE» la
 *  verificación de velocidad si un tramo llega a 6.4 m/s. */
interface RciTub {
  Vmax: NumIn;
  Pcomp: NumIn;
}

/** Mangueras de bomberos: largo en la succión de la bomba y en el tanque, y duración de la
 *  descarga que el tanque debe sostener. Ej: duracion=60 dimensiona el tanque de NFPA 22. */
interface RciMang {
  mangBomba: string;
  mangTanque: string;
  duracion: NumIn;
}

/** Rociadores de protección especial (SP): una demanda aparte de la del riesgo general —
 *  clase de almacenamiento, n.º de rociadores simultáneos, diámetro y cota mínima de salida
 *  (m). Ej: clase='Almacenamiento en estantes' con num=12 añade su demanda a la bomba. */
export interface RciSp {
  clase: string;
  num: NumIn;
  rociado: string;
  diam: NumIn;
  zMinSalida: NumIn;
}

/** Cuarto de bombas: margen de presión, churn (fchurn), eficiencias (etaN/eta150, %), factor
 *  de servicio (fs), succión (material/diámetro/largo + accesorios c90/tee/comp/chq), niveles
 *  del tanque (zFondo/hmin/hmax, m), altitud (m s. n. m. — ajusta la presión atmosférica del
 *  NPSH (Net Positive Suction Head, carga neta positiva de succión)) y jockey (qjockey). */
export interface RciBomba {
  margen: NumIn;
  qrManual: NumIn;
  fchurn: NumIn;
  etaN: NumIn;
  eta150: NumIn;
  fs: NumIn;
  zFondo: NumIn;
  hmin: NumIn;
  hmax: NumIn;
  matSuc: string;
  dnSuc: string;
  lSuc: NumIn;
  c90: NumIn;
  tee: NumIn;
  comp: NumIn;
  chq: NumIn;
  altitud: NumIn;
  patmManual: NumIn;
  tagua: NumIn;
  npshr: NumIn;
  margenNpsh: NumIn;
  qjockey: NumIn;
}

/** Volumen extra del tanque (m³) además del que exige la duración de mangueras. Ej:
 *  vextra=5 suma 5 m³ al V total de NFPA 22. */
interface RciTanque {
  vextra: NumIn;
  vconsumo?: NumIn;
}

/** Siamesa (conexión de bomberos a la calle): n.º de entradas y rosca, altura sobre el NPT
 *  (m), material/diámetro y su tubería de alimentación (L y accesorios). Ej: entradas=2 con
 *  dn='4"' y L=15 calcula la presión que debe entregar la bomba de bomberos. */
export interface RciSia {
  n: NumIn;
  entradas: NumIn;
  rosca: string;
  npt: NumIn;
  h: NumIn;
  mat: string;
  dn: string;
  L: NumIn;
  c90: NumIn;
  tee: NumIn;
  chq: NumIn;
  cierre: string;
  drenaje: string;
  hidrante: NumIn;
}

/** Gabinete dibujado en el plano (gris): el elemento del motor `tipo:'gabinete'` con código
 *  GABn. Ej: {code:'GAB1', npt:3.5, planId:'12'} — npt = nptBase del piso donde cayó. */
export interface RciGabinete {
  code: string;
  npt: number;
  planId: string;
}

/** Sección del montante RCI (Red Contra Incendio) en UN piso: lo que el dibujo midió en ese
 *  piso (material/diámetro del bajante asociado), no el primer montante del proyecto.
 *  Ej: {planId:'p3', piso:'P3', dnNominal:'4"', modo:'manual'} usa 4" en la fila que nace en P3. */
export interface SeccionMontantePiso {
  /** Id estable del plano del piso. */
  planId: string;
  /** Nombre del piso (label); desempate cuando varios pisos comparten planId (ejemplo 'A'). */
  piso: string;
  /** Montante físico asociado (código/id del bajante); ausente = sin distinguir. */
  montanteId?: string;
  material?: string;
  /** Diámetro nominal dibujado ('auto'/'' = sin elegir en el dibujo). */
  dnNominal?: string;
  /** 'manual' = diámetro físico concreto del dibujo; 'auto' = lo resuelve el motor (dnM global). */
  modo?: 'auto' | 'manual';
  /** Diámetro ya resuelto al extraer (espejo del nominal concreto; el motor lo usa si viene). */
  dnResuelto?: string;
}

/** Montante NFPA 14 (standpipe): material/diámetro, alturas de salida de manguera (hS) y de
 *  derivación del piso (hD, en m sobre el NPT (Nivel de Piso Terminado)), cota de la base y la
 *  ruta del cuarto de bombas. */
export interface MontCfg {
  mat: string;
  dn: string;
  hS: NumIn;
  hD: NumIn;
  zBase: NumIn;
  holgura: NumIn;
  cuarto: TuberiaRow[];
}

/** Un montante del edificio (puede haber varios): su id, nombre y los pisos (índices de
 *  nivel) que atiende. Ej: {id:'M1', nombre:'Montante norte', pisos:[0,1,2]}. */
export interface MontanteCfg {
  id: string;
  nombre: string;
  pisos: number[];
}

/* `def`/`nombre` los marca el extractor: def=true solo si el usuario definió ese nudo con nombre
 * propio en el dibujo (ini/fin digitado real, no código automático); nombre es ese texto, que es
 * lo que la tabla Nudos muestra en vez de la clave hidráulica automática. */
/** Cota de un nodo del árbol de la red (z, en m — la misma referencia que zRam). Ej:
 *  nodos:{A:{z:3.5}} fija la altura del nudo A para el perfil de presiones. */
interface NodoCfg {
  z: NumIn;
  def?: boolean;
  nombre?: string;
}

/** Una red de piso (planta arquitectónica): ramales y tramos en árbol hasta la derivación (raiz).
 *  Las cotas viven en nodos (modelo actual); zRam es la cota común de los ramales. */
export interface Red {
  raiz?: string;
  mat?: string;
  zRam?: NumIn;
  nodos?: Record<string, NodoCfg>;
  ramales: TuberiaRow[];
  tramos: TuberiaRow[];
}

/** Generador rápido de pisos del formulario: n.º de sótanos, n.º de pisos, altura de piso
 *  (m), altura de salida de manguera (m) y cota del piso 1 (m). Ej: {sot:1, pis:5, h:3.2}
 *  crea 6 niveles encadenados. */
interface PisoGen {
  sot: number;
  pis: number;
  h: number;
  hs: number;
  z1: number;
}

/** Fila de la tabla «Pisos del edificio»: nombre/NPT (Nivel de Piso Terminado) y planta
 *  llegan del PLANO (gris); riesgo, sistema, techo, QR, K, S, L, DMR (distancia máxima de
 *  rociador a muro) y salidas se editan. Ej: salida='2½" + 1½"' marca un gabinete Clase III
 *  en ese piso. */
export interface PisoRow {
  nombre: string;
  npt: NumIn;
  uso?: string;
  planta: string;
  /** «Piso tipo» digitado por el usuario (A, B…). Nace VACÍO y NO es la planta de cálculo:
   *  `planta` sigue siendo el id del plano que usa el motor para buscar su red. */
  pisoTipo?: string;
  /** Almacenamiento por piso: '' = Por definir, 'No', 'Sí'. Con 'Sí' el riesgo mínimo es
   *  G2 y las fichas del piso (clas.zonasAlmacenamiento con piso = planId) se revisan. */
  almacen?: string;
  /** Evita volver a copiar zonas si el piso ya inicializó o guardó sus fichas propias. */
  zonasInicializadas?: boolean;
  /** Fichas heredadas que se quitaron solo en este piso. */
  zonasOmitidas?: string[];
  riesgo: string;
  sistema: string;
  htecho: NumIn;
  qr: string;
  constr: string;
  techoIncl: string;
  ocultoComb: string;
  K: NumIn;
  /** Presión mínima del rociador del piso (psi). Vacío = la global de roc.Pmin. */
  Pmin?: NumIn;
  S: NumIn;
  L: NumIn;
  /** Distancia máxima de rociador a muro (m). Vacío = la global de roc.Dmuro. */
  Dmuro?: NumIn;
  salida: string;
  /** Montante físico EXPLÍCITO de este piso (asociación gabinete↔montante); sin él el motor
   *  solo usa la sección cuando hay UNA sola candidata para el piso (ambigua = pendiente). */
  montanteId?: string;
  tip: string;
  /** Id del plano dueño de la fila (lo escribe el extractor; GRIS). Ej: '12'. */
  planId?: string;
  vreg?: string;
  vrp?: string;
}

/** Bloque de pisos del edificio: zBomba (cota de la bomba, m), la planta activa, el
 *  representativo por tipología (rep), el generador (gen) y las filas (rows). Ej:
 *  rep:{T1:'Piso 3'} calcula la red de T1 sobre el NPT de P3. */
export interface RciPisos {
  zBomba: NumIn;
  activa: string;
  /** Representativo elegido a mano por tipología: id de tipología → nombre del piso. */
  rep: Record<string, string>;
  /** ★ de cada «Nivel tipo» (nombre de tipo → nombre del piso). El primero que se define manda. */
  tipoRep?: Record<string, string>;
  estado: Record<string, string>;
  gen: PisoGen;
  rows: PisoRow[];
}

/** Datos de informe: matrícula profesional y revisiones (van a la memoria de cálculo). Ej:
 *  matricula='CC 123456 - CIVIL'. */
export interface RciInf {
  secs: Record<string, unknown>;
  matricula: string;
  revs: unknown[];
}

/** Estado completo de entradas del proyecto RCI. Ej: clas.riesgo = "Riesgo leve" elige la fila
 *  de HZ que gobierna densidad, área y duración. */
export interface RciState {
  /** Versión local para no pisar a otro editor. Se excluye del documento enviado. */
  revisionLocal?: { ts: string; cuenta: string; proyecto: string; sesion: string };
  meta: RciMeta;
  local: RciLocal;
  clas: RciClas;
  roc: RciRoc;
  tub: RciTub;
  mang: RciMang;
  sp: RciSp;
  bomba: RciBomba;
  tanque: RciTanque;
  sia: RciSia;
  inf: RciInf;
  montantes: MontanteCfg[];
  redes: Record<string, Red>;
  mont: MontCfg;
  esp: EspAcc[];
  pisos: RciPisos;
  notas: string;
  /** Gabinetes GABn leídos del DIBUJO (gris): código, NPT del piso donde caen y planId de su
   *  plano. Alimenta la ruta de montantes/gabinetes de building.ts. Ej:
   *  [{code:'GAB1', npt:3.5, planId:'12'}]. */
  gabinetes?: RciGabinete[];
  /** Ajustes manuales de Leq (m) de los tramos SINTÉTICOS de la ruta de gabinetes, por identidad
   *  física (claveTramoRuta: montante + nudo inicial + nudo final). 0 es un ajuste válido. Una
   *  clave sin tramo vivo queda desvinculada (nunca salta a otro tramo por posición). Los tramos
   *  del cuarto son filas persistidas: su ajuste vive en su propio `leqManual`. */
  ajustesLeqRuta?: Record<string, number>;
  /** Secciones del montante por piso leídas del dibujo (gris); sin ellas el motor usa el
   *  diámetro global del montante (mont.dn/dnM) como antes. */
  seccionesMontante?: SeccionMontantePiso[];
  /** Coeficientes C adoptados por el diseñador, por material: { "Acero SCH 40": { h: 120, s: 100 } }. */
  cmat?: Record<string, { h?: NumIn; s?: NumIn }>;
  /** Interruptor del cálculo automático de red (legado de la UI). */
  auto?: { on?: boolean };
}
