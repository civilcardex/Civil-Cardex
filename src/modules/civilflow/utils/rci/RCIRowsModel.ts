/** Modelo de filas de la UI de diseño RCI (Red Contra Incendio): convierte el estado del motor
 *  y su resultado en las filas planas de las tablas (puro, sin React ni storage). Ej:
 *  filasRamales(red, rd)[1].Q = 50.75 (el ramal R1 del ejemplo cierra con 50.75 gpm). */
/* Fachada: el contenido vive en rowsModel/ (defaults, filas, navegación y resultados Kv). */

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
  filasTipologias,
  resumenTipologias,
  filasRamales,
  desgloseDeTramo,
  filasTramos,
  GRUPOS_CHECK,
  grupoDeCheck,
  filasVerificaciones,
  brazoAccessories,
  kvRociadorDiseno,
  kvRociadorCobertura,
  kvSiamesa,
  kvBombaTanque,
} from './rowsModel/index.ts';
export type { FilaTipologia, FilaRamalRci, FilaTramoRci, KvRci } from './rowsModel/index.ts';
