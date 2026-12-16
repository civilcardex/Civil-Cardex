import type { PlanoRamal } from './PlanoState.ts';

// Invierte la dirección de un ramal en el sitio: revierte el orden de sus puntos e intercambia
// todo campo simétrico por extremo para que cada uno siga refiriéndose al extremo físico
// correcto después. Las flechas de dirección de flujo (renderRamales.ts, derivadas en vivo de
// pts[0] vs pts[último]) se voltean solas como resultado — no hace falta un campo de dirección
// aparte.
/** Le da la vuelta a un ramal en su sitio: invierte sus puntos y permuta
 *  inicio/fin (accesorios, diámetros, aparatos, ini/fin y rótulos arrastrados),
 *  para que cada dato siga en su extremo físico. Ej: [[0,0],[10,0]] queda [[10,0],[0,0]]. */
export function reverseRamalEndpoints(ramal: PlanoRamal): void {
  const tmpAcc = ramal.accesorioInicio;
  ramal.accesorioInicio = ramal.accesorioFin;
  ramal.accesorioFin = tmpAcc;
  const tmpDiam = ramal.diametroInicio;
  ramal.diametroInicio = ramal.diametroFin;
  ramal.diametroFin = tmpDiam;
  const tmpApp = ramal.aparatoInicio;
  ramal.aparatoInicio = ramal.aparatoFin;
  ramal.aparatoFin = tmpApp;
  const tmpIniFin = ramal.ini;
  ramal.ini = ramal.fin;
  ramal.fin = tmpIniFin;
  permutarEtiquetasExtremos(ramal);
  ramal.pts.reverse();
}

/** Permuta las posiciones arrastradas de las etiquetas Inicio/Fin (coordenadas de plano) para
 *  que sigan al extremo físico cuando el ramal se invierte.
 *  Ej: { fin: [10,20] } → { ini: [10,20] }. */
export function permutarEtiquetasExtremos(ramal: PlanoRamal): void {
  const ext = ramal.extremosEtiquetas;
  if (!ext) return;
  const tmp = ext.ini;
  ext.ini = ext.fin;
  ext.fin = tmp;
  // No dejar claves con undefined: el objeto se serializa tal cual al guardar el plano.
  if (ext.ini === undefined) delete ext.ini;
  if (ext.fin === undefined) delete ext.fin;
}
