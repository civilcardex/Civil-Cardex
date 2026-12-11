/**
 * Formación de las filas T de los CONECTORES trazados a mano (M-02, revisión 2026-12-11):
 * aísla el armado de la presentación de un conector (de/a orientados hacia la derivación,
 * textos de extremo, conteo de accesorios y desglose de planta) de la caminata topológica
 * del pipeline. La conectividad (qué nudo es `de` y cuál `a`) llega ya resuelta.
 * Ej: conector B→C con la derivación en B y sin nudo derivado → fila T C→B.
 */
import type { TuberiaRow } from '../../../lib/rci/types.ts';
import type { RawElement } from '../../drawingSyncTypes.ts';
import { RE_CODO45, RE_CODO90, RE_TEE, contarAcc } from './puras.ts';

export interface ConectorDib {
  t: {
    id: string;
    el: RawElement;
    mat: string;
    dn: string;
    L: number;
    acc: { tipo: string; idx: number }[];
  };
  de: string;
  a: string;
}

/**
 * Fila T de un conector a mano. `textoExtremo(el, esIni)` devuelve el texto definido por el
 * usuario (o el ROC-N) del extremo; `nombreDe(id)` la etiqueta de la fila (T#).
 * @param c - Conector con su conectividad ya resuelta y el trazo del dibujo.
 * @param letraDeriv - Clave de la derivación (para orientar el flujo hacia ella).
 * @param sinDeriv - Piso sin montante: no se orienta.
 * @param textoExtremo - Texto del extremo del trazo.
 * @param nombreDe - Etiqueta de la fila (T1, T2…).
 * @returns Fila de tramo lista para la tabla.
 */
export function filaDeConector(
  c: ConectorDib,
  letraDeriv: string,
  sinDeriv: boolean,
  textoExtremo: (el: RawElement, esIni: boolean) => string,
  nombreDe: () => string,
): TuberiaRow {
  /* Orientación hidráulica: el conector sale en el orden dibujado (ini→fin), pero el tramo
   * debe descargar HACIA la derivación. Si un extremo es la derivación y el otro no, se
   * voltea (y con él los textos ini/fin de sus extremos). */
  const alReves = !sinDeriv && c.de === letraDeriv && c.a !== letraDeriv;
  return {
    nombre: nombreDe(),
    de: alReves ? c.a : c.de,
    a: alReves ? c.de : c.a,
    iniDibujo: textoExtremo(c.t.el, alReves ? false : true),
    finDibujo: textoExtremo(c.t.el, alReves ? true : false),
    mat: c.t.mat,
    dn: c.t.dn || 'auto',
    L: c.t.L,
    c45: contarAcc(c.t.acc, RE_CODO45),
    c90: contarAcc(c.t.acc, RE_CODO90),
    tee: contarAcc(c.t.acc, RE_TEE),
    mar: '',
    comp: '',
    ret: '',
    esp: '',
    leqOtros: '',
    id: c.t.id,
    desgPlanta: c.t.L,
  };
}
