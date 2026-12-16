/**
 * Tipos de equipos del motor RCI (Red Contra Incendio): demanda y seleccion de bomba
 * (Demanda, BombaResult), siamesa (SiaResult), rociadores especiales (SpResult), tanque
 * (TanqueResult), verificaciones (Verificacion) y el resultado completo (RciResult).
 * types.ts los reexporta; dependencias solo de tipo.
 */
import type { RciSia, TuberiaRow } from './networkInputTypes';
import type { Criterios, Edificio, RedResult, RouteResult } from './networkResultTypes';

/** Una demanda contra la curva de la bomba: rociadores (D1) o montantes (D2). */
export interface Demanda {
  Q: number;
  Pdes: number;
  Psuc: number;
  P: number;
  disp?: number;
}

/** Selección de la bomba principal (NFPA 20) y sus datos de succión. Ej: Pnom = 141 psi con
 *  Qnom = 500 gpm y motor de 75 HP en el ejemplo. */
export interface BombaResult {
  IDs: number;
  Cs: number;
  leqS: number;
  LtS: number;
  D1: Demanda;
  D2: Demanda | null;
  Qdem: number;
  Qnom: number;
  Pnom: number;
  Pchurn: number;
  P150: number;
  ca: number;
  cb: number;
  curve: (q: number) => number;
  Pmaxsis: number;
  HPr: number;
  HP150: number;
  HPmot: number;
  Patm: number;
  pv: number;
  HfS: number;
  NPSHd: number;
  Vsuc: number;
  DsucMin: number;
  DdesMin: number;
  Ncab: number;
  DsucAd: number;
  PsMin: number;
  JkStop: number;
  JkStart: number;
  PpStart: number;
  Qjockey: number;
  DintReq: number;
}

/** Siamesa (conexión de bomberos, NFPA 14): presión que debe entregar el carro en las entradas. */
export interface SiaResult {
  S: RciSia;
  z: number;
  res: RouteResult | null;
  rows: TuberiaRow[];
  P: number | null;
  Q: number | null;
  alto: boolean;
  combinado: boolean;
}

/** Resultado del cálculo de rociadores especiales (SP): presión/caudal requeridos, duración y
 *  sus filas de tubería. Ej: Preq=175 psi entra a la comparación «gobierna la mayor» de la
 *  bomba. */
export interface SpResult {
  activo: boolean;
  Preq: number;
  Qreq: number;
  dur: number;
  rows: TuberiaRow[];
  zAuto?: number;
  zMin?: number;
}

/** Tanque de almacenamiento (NFPA 22). Ej: V = 56.78 m³ útiles gobernados por los montantes. */
export interface TanqueResult {
  tip: string | null;
  dur: number;
  Vroc: number;
  Vsp: number;
  Vincendio: number;
  Vconsumo: number | null;
  Vextra: number;
  Vtotal: number | null;
  V: number;
}

/** Una verificación normativa con su estado y a dónde ir a corregir el dato. */
export interface Verificacion {
  lab: string;
  st: string;
  val: string;
  nor: string;
  guide: string;
  go?: string[];
}

/** Resultado completo de compute(): todo lo que la memoria de cálculo y las fases siguientes
 *  consumen. Ej: R.red.rt.P = 37.70 psi es la presión en la derivación del piso activo. */
export interface RciResult {
  roc: Criterios;
  branches: Record<string, RouteResult>;
  gen: null;
  red: RedResult | null;
  edif: Edificio;
  effRamales: { id: string; nombre: string; rows: TuberiaRow[] }[];
  Nop: number;
  Qroc: number;
  gab: RouteResult | null;
  sp: SpResult;
  sia: SiaResult | null;
  alim: RouteResult;
  effAlim: TuberiaRow[];
  bomba: BombaResult;
  tanque: TanqueResult;
  checks: Verificacion[];
  count: Record<string, number>;
}
