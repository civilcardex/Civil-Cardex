/** Dibujo automático de la red rci (Red Contra Incendio) con S/L del proyecto: siembra rociadores colgantes cada S (m) desde el inicio del trazo (pts[0]) y crea paralelos separados L (m). Muros/separación NO bloquean: se chequean al «Cerrar dibujo».
 * Ej: sembrarRociadores(eng, "RRCI1", 3.2) deja un rociador en la cabeza y uno cada 3,2 m.
 */

export {
  rociadorFluye,
  fijarFluyeRociador,
  circulosVisiblesDe,
  numeroRociador,
  ramalConRociadores,
  ramalesDelMismoRociador,
  valorRociadorNuevo,
  esEtiquetaRociador,
  huecoMaxS,
} from './sprinklerLabels.ts';

export {
  sembrarRociadores,
  renumeraRociadores,
  activarRociadoresDeArea,
} from './sprinklerSeeding.ts';

export {
  ejeDominanteHorizontal,
  crearRamalesParalelos,
  chequeoMurosTrazo,
} from './parallelRamales.ts';

export type { LadoParalelo } from './parallelRamales.ts';

export { analizarMurosTrazo, distPoli } from './sprinklerWallChecks.ts';
export type { AnalisisMurosTrazo } from './sprinklerWallChecks.ts';
