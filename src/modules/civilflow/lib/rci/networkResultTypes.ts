/**
 * Tipos de resultados del calculo de red del motor RCI (Red Contra Incendio): contexto de
 * corrida (CalcCtx), rutas calculadas (RouteResult), arbol resuelto (RedResult) y edificio
 * (Edificio). types.ts los reexporta; dependencias solo de tipo.
 */
import type { MontCfg, MontanteCfg, NumIn, TuberiaRow } from './networkInputTypes';
import type { EspAcc, HzEntry } from './tables';

/* ---------------- Resultados del cálculo ---------------- */

/** Contexto compartido de una corrida hidráulica: criterios, límites del proyecto y los Keq de
 *  los ramales ya calculados (para equilibrar aportes). Ej: Vmax = 6 m/s por defecto. */
export interface CalcCtx {
  cmat?: Record<string, { h?: NumIn; s?: NumIn }>;
  K: number;
  Pmin: number;
  sistema: string;
  Vmax: number;
  Pcomp: number;
  PreqSP: number;
  claseSP: string;
  branches: Record<string, RouteResult>;
  /** Catálogo de accesorios especiales (se asigna justo después de crear el ctx, como en el HTML). */
  esp?: EspAcc[];
  hD?: number | null;
  /** Ø efectivo de la sección del montante del piso base: el ramal final de derivación
   *  (derivFinal, el que llega al gabinete/montante) lo toma SIEMPRE (ped. usuario 2026-12-30). */
  dnMontante?: string;
}

/** Cálculo de una tubería individual cuando los datos son completos. */
export interface PipeCalc {
  ok: true;
  id: number;
  C: number;
  /** Leq EFECTIVA (m): la manual si existe; si no, leqAuto. */
  leq: number;
  /** Leq automática (m) de accesorios vigentes, aunque haya manual encima. */
  leqAuto: number;
  /** Leq manual aplicada (m) o null en modo auto. */
  leqManual: number | null;
  leqFit: number;
  /** Leq (m) de la VRP gestionada en esta fila (0 si no aplica); ya incluida en leqAuto. */
  leqVrp: number;
  Lt: number;
  pfu: number;
  Pf: number;
  PfL: number;
  PfAcc: number;
  Pe: number;
  Pfin: number;
  V: number;
  leqEsp: number;
  dpEsp: number;
  espUnk: string[];
  espDet: string[];
}

/** Resultado de pipeRow: cálculo completo o el error que impide calcular. */
export type PipeRowRes = PipeCalc | { ok: false; err: string };

/** Una fila ya calculada dentro de una ruta: arranca en Pini con caudal Q y termina en Pfin.
 *  En la rama inválida Pini/q/Q/dnUsed pueden faltar (fila tras un error anterior). */
export type FilaRoute =
  | { ok: false; err: string; Pini?: number; q?: number; Q?: number; dnUsed?: string }
  | ({
      ok: true;
      Pini: number;
      q: number;
      Q: number;
      dnUsed: string;
      chkV: string;
      chkP: string;
    } & PipeCalc);

/** Resultado de route() sobre una secuencia de filas. Ej: la ruta de gabinetes cierra con
 *  Pend = 127.36 psi y Qend = 500 gpm en el ejemplo de verificación. */
export interface RouteResult {
  rows: FilaRoute[];
  Pend: number;
  Qend: number;
  valid: boolean;
  nSpr: number;
  nIndiv: number;
  qFix: number;
  /** K equivalente Q/√P que calcRamal agrega para el equilibrio de nudos. */
  Keq?: number;
  dn?: string;
  Vmax?: number;
}

/** Un ramal dentro del cálculo de la red: el row de entrada más su brazo calculado. */
export interface RamalCalc {
  r: TuberiaRow;
  i: number;
  id: string;
  nombre: string;
  dib: number | null;
  fl: number;
  auto: boolean;
  n0: number;
  n1: number;
  rEff?: TuberiaRow;
  rows?: TuberiaRow[];
  res?: RouteResult;
  brazo: number | null;
  Qeq?: number;
  Peq?: number;
}

/** Un tramo (tubería común entre nudos) dentro del cálculo de la red: el row de entrada, de
 *  qué nudo a qué nudo va y su ruta calculada. Ej: de:'A' a:'B' con res valida la tubería que
 *  alimenta el ramal. */
export interface TramoCalc {
  t: TuberiaRow;
  i: number;
  de: string;
  a: string;
  ramal?: RamalCalc;
  res?: RouteResult | null;
  row?: TuberiaRow;
  Qeq?: number;
}

/** Aporte que llega a un nudo: un ramal (con su calc) o un tramo que viene de otro nudo. */
export type Inflow =
  | { tipo: 'ramal'; x: RamalCalc; P: number; Q: number; Qb?: number }
  | { tipo: 'tramo'; y: TramoCalc; P: number; Q: number; Qb?: number };

/** Un nudo del árbol de la red: los aportes que le llegan (inflows), la salida (out) y la
 *  presión/caudal resueltos. Ej: gov = el aporte que GOBIERNA el nudo (el de P más alta). */
export interface NudoCalc {
  nombre: string;
  inflows: Inflow[];
  out: TramoCalc | null;
  /** TODAS las salidas del nudo (un nudo puede ramificar en varias): `out` conserva la última. */
  outs?: TramoCalc[];
  P?: number;
  Q?: number;
  gov?: Inflow;
  solved?: boolean;
  Peq?: number;
}

/** Resultado de computeRed: el árbol resuelto desde el rociador más remoto hasta la raíz. */
export interface RedResult {
  rams: RamalCalc[];
  tramos: TramoCalc[];
  nodes: Record<string, NudoCalc>;
  root: string;
  rt: NudoCalc | null;
  errs: string[];
  /** Avisos que NO invalidan el piso (p. ej. un ramal exportado sin nudo de conexión). */
  avisos: string[];
  Nop: number;
  dibTot: number;
  flTot: number;
  desc: string;
}

/** Criterios de diseño de rociadores (NFPA 13-2025, Tabla 19.2.3.1.1) para una clasificación y
 *  una geometría. Ej: Adis = 1066.24 ft² con QR y techo de 5.30 m en el ejemplo. */
export interface Criterios {
  hz: HzEntry;
  K: number;
  Pmin: number;
  S: number;
  L: number;
  /** Lados EFECTIVOS de cobertura (m): max(S, 2·Dmuro) y max(L, 2·Dmuro). */
  Sef: number;
  Lef: number;
  /** Distancia máxima de rociador a muro (m); 0 = sin dato (check PENDIENTE). */
  Dmuro: number;
  HtFt: number;
  FSeco: number;
  RedQR: number;
  Adis: number;
  Llargo: number;
  Acorto: number;
  Acmax: number;
  Areal: number;
  Nreq: number;
  Nramal: number;
  Nramales: number;
  Nultimo: number;
  Q1: number;
  Prem: number;
  Qteo: number;
  Qmang: number;
  dmin: number;
  dmax: number;
}

/** Tipología: pisos con los mismos criterios y la misma planta. Ej: T1 con pisos [2,1,0]
 *  (P1, P2, P3 por índice) cuando los tres comparten riesgo, sistema y planta. */
export interface Tipologia {
  id: string;
  key: string | null;
  /** «Nivel tipo» digitado por el usuario (A, B…). Vacío en las tipologías automáticas. */
  tipo?: string;
  /** true cuando el piso ★ del tipo no está en este grupo (criterios divergentes). */
  variante?: boolean;
  pisos: number[];
  mixed: number[];
  base: number;
  auto: boolean;
  highest: number;
  rep: number;
  roc: Criterios;
  hts: (number | null)[];
  enEntradas: boolean;
  planta: string;
  sistema?: string;
  riesgo: string;
}

/** Agrupación de pisos que compute() recibe: groups + tipOf (tipología de cada fila) + idx
 *  (filas ordenadas por NPT). activeId replica el activeTipId() del HTML. */
export interface Tips {
  groups: Tipologia[];
  tipOf: (string | null)[];
  idx: number[];
  activeId: string;
}

/** Una tipología ya calculada: su red (rd), el punto de operación (P, Q en la derivación) y la
 *  altura hD de esa derivación. pend = aún sin red dibujada. */
export interface TipCalc {
  g: Tipologia;
  pend?: boolean;
  ok?: boolean;
  rd?: RedResult;
  P?: number | null;
  Q?: number | null;
  hD?: number | null | undefined;
  roc: Criterios;
  riesgo: string;
}

/** Piso del edificio ya mapeado: el row más índice, decisión de VRP (Válvula Reductora de
 *  Presión) y válvula reguladora por piso. */
export interface PisoRowF {
  i: number;
  nombre: string;
  /** Id del plano del piso (identidad estable para secciones/ajustes); '' si el row no lo trae. */
  planId?: string;
  /** Montante físico explícito del piso (asociación gabinete↔montante), si el diseñador lo fijó. */
  montanteId?: string;
  npt: number | null;
  salida: string;
  sinRoc: boolean;
  vreg: string;
  vrp: string;
}

/** Salida del perfil por piso: geometría (zT/zS), punto de la red (Preq/Q), presión requerida en
 *  bomba (res.Pend), holgura, estáticas y decisiones de válvulas. */
export interface PisoOut {
  f: PisoRowF;
  tId?: string;
  t?: TipCalc | null;
  zT: number | null;
  zS: number | null;
  rows?: TuberiaRow[];
  res?: RouteResult;
  Preq?: number;
  Q?: number;
  Pst?: number;
  PstS?: number;
  Qp?: number;
  avail?: number;
  holg?: number;
  disp?: number;
  okH?: boolean;
  vrpReq?: boolean;
  vrpSet?: number | null;
  vrp?: boolean;
  vrpFalta?: boolean;
  /** Leq (m) de la VRP efectiva de la derivación, ya sumada UNA vez a la fila de derivación. */
  vrpLeq?: number | null;
  /** Pérdida de fricción (psi) de la VRP al caudal local = J × Leq. */
  vrpDp?: number | null;
  /** Diferencial mínimo de regulación publicado (psi), límite aparte de la fricción. */
  vrpDifMin?: number | null;
  /** Origen del estado VRP: automática por estática, forzada en Tipologías, faltante por «No»,
   *  sin derivación de rociadores («no») o pendiente de datos del fabricante. */
  vrpOrigen?: 'auto' | 'forzada' | 'falta' | 'pendiente' | 'no' | null;
  /** Motivo cuando la VRP no puede valorarse (sin Ø, sin J, sin ficha, fuera de rango…). */
  vrpPendiente?: string | null;
  /** Presión disponible aguas ARRIBA de la VRP (psi): o.disp + ΔP de la válvula. */
  vrpDispAntes?: number | null;
  /** Margen (psi) contra el mayor de los límites inferiores (ΔP fricción, dif. mínimo). */
  vrpMargen?: number | null;
  res15?: number | null;
  regRes?: boolean;
  regEst?: boolean;
  regReq?: boolean;
  reg?: boolean;
  regFalta?: boolean;
}

/** Edificio completo: una red por tipología, montante, ruta de gabinetes y perfil por piso. */
export interface Edificio {
  M: MontCfg;
  zB: number;
  zBase: number;
  hS: number;
  floors: PisoRowF[];
  groups: Tipologia[];
  typ: Record<string, TipCalc>;
  activeId: string;
  active?: TipCalc;
  pf: PisoOut[];
  outs: PisoOut[];
  /** Pisos con salida definida pero SIN cota (NPT faltante): nunca entran a `outs`; building les
   *  deja una fila incompleta visible al final de la vertical (no desaparecen en silencio). */
  outsSinCota?: PisoOut[];
  gabRows: TuberiaRow[];
  dnM: string;
  qMax: number;
  qRocMax: number;
  cuarto: TuberiaRow[];
  montantes: MontanteCfg[];
  mont: MontanteCfg;
  /** Piso que gobierna la selección de la bomba (mayor presión neta). */
  gov?: PisoOut | null;
  PstMax?: number;
  hmin?: number;
  Pc?: number;
  /** true si el bucle bomba ↔ VRP no convergió en el tope de iteraciones: resultados
   *  provisionales que deben mostrarse como pendientes, no como cumplimiento. */
  vrpCiclo?: boolean;
}
