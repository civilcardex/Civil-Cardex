/** Modelo de filas de la UI de diseño RCI (Red Contra Incendio): convierte el estado del motor
 *  y su resultado en las filas planas de las tablas (puro, sin React ni storage). Ej:
 *  filasRamales(red, rd)[1].Q = 50.75 (el ramal R1 del ejemplo cierra con 50.75 gpm). */
export {
  SINO,
  AUTO_SI_NO,
  SISTEMAS,
  RIESGOS,
  CONSTR_OPCIONES,
  CLASES_SP,
  MATERIALES,
  DIAMETROS,
  ZONAS_SIS,
  sembrarRci,
} from './rowsModel/defaults.ts';
export {
  filasTipologias,
  resumenTipologias,
  filasRamales,
  desgloseDeTramo,
  filasTramos,
} from './rowsModel/rows.ts';
export type { FilaTipologia, FilaRamalRci, FilaTramoRci } from './rowsModel/rows.ts';
export { GRUPOS_CHECK, grupoDeCheck, filasVerificaciones } from './rowsModel/checksNavigation.ts';
export {
  brazoAccessories,
  detalleAccesoriosBrazo,
  espDesdeConteos,
  type AccDetalle,
  type AccDetalleFila,
} from './rowsModel/brazoAccessories.ts';
export { kvRociadorDiseno, kvRociadorCobertura, kvSiamesa } from './rowsModel/kvResults.ts';
export type { KvRci } from './rowsModel/kvResults.ts';
