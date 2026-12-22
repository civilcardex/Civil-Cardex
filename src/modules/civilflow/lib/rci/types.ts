/**
 * Tipos del motor RCI (Red Contra Incendio): el estado de entradas (RciState) y la forma de cada
 * resultado intermedio de compute(). Todos los módulos del motor importan sus tipos de aquí para
 * no crear ciclos de import. Ej: st.redes["A"].ramales[0].Lr = 18.67 (m de punta a conexión).
 */

export type { EspAcc, HzEntry, PipeSpec } from './tables';

export type {
  NumIn,
  TuberiaRow,
  RciLocal,
  RciClas,
  ZonaAlmacenamientoRci,
  RciRoc,
  RciSp,
  RciBomba,
  RciGabinete,
  MontCfg,
  MontanteCfg,
  SeccionMontantePiso,
  Red,
  PisoRow,
  RciPisos,
  RciInf,
  RciState,
} from './networkInputTypes';
export type {
  CalcCtx,
  PipeCalc,
  PipeRowRes,
  FilaRoute,
  RouteResult,
  RamalCalc,
  TramoCalc,
  Inflow,
  NudoCalc,
  RedResult,
  Criterios,
  Tipologia,
  Tips,
  TipCalc,
  PisoRowF,
  PisoOut,
  Edificio,
} from './networkResultTypes';
export type {
  Demanda,
  BombaResult,
  SiaResult,
  SpResult,
  TanqueResult,
  Verificacion,
  RciResult,
} from './equipmentTypes';
