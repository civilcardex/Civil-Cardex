/** Números de rociador de un piso: reparte el consecutivo ROC-N entre los accesorios de cada
 *  trazo — primero los números ya dibujados, luego el siguiente libre desde 1 en orden de
 *  recorrido. Ej: un trazo con #2 dibujado y otro sin número → el sin número recibe 1. */
import { numeroRociador } from '../../../lib/PlanoEngine/RCIAutoDraw.ts';
import type { AccDib } from './types.ts';

/** Números de rociador DIBUJADOS en un conjunto de accesorios: rango mín–máx para la columna
 *  «Rociadores n.º»; null si no hay ninguno. Ej: [rociador#3, sin número asignado 5] → { min: 3,
 *  max: 5 }. */
export function numerosRociadorEn(
  accs: readonly AccDib[],
  asignados?: ReadonlyMap<number, number>,
): { min: number; max: number } | null {
  const nums = new Set<number>();
  for (const a of accs) {
    const lbl = numeroRociador(a.tipo);
    const n = lbl ? parseInt(lbl.slice(4), 10) : (asignados?.get(a.idx) ?? NaN);
    if (Number.isFinite(n)) nums.add(n);
  }
  return nums.size ? { min: Math.min(...nums), max: Math.max(...nums) } : null;
}

/* Primero se recogen los #N ya dibujados (mandan: conservan su número, repetidos cuentan una
 * vez); después los pendientes reciben el siguiente libre desde 1. Manda el primer accesorio
 * visto por vértice (inicio/fin y accMed del mismo vértice no duplican). */
/**
 * Correlativo de rociadores sin número en el dibujo: siguiente consecutivo libre del piso en
 * orden de recorrido, para que «Rociadores n.º» muestre el rango de TODOS los dibujados.
 * @param trazos - Trazos en orden de recorrido, con su `orden` y sus accesorios (`acc`).
 * @returns Mapa trazo (`orden`) → vértice (`idx`) → número asignado o dibujado.
 * Ej: [{ rociador#2 en idx 0 }, { rociador sin número en idx 1 }] → { 0: 2, 1: 1 }.
 */
export function asignarNumerosRociador(
  trazos: readonly { orden: number; acc: readonly AccDib[] }[],
): Map<number, Map<number, number>> {
  const asignadosPorTrazo = new Map<number, Map<number, number>>();
  const usados = new Set<number>();
  const pendientes: { orden: number; idx: number }[] = [];
  for (const t of trazos) {
    const vistos = new Set<number>();
    for (const a of t.acc) {
      if (!/rociador/i.test(a.tipo) || vistos.has(a.idx)) continue;
      vistos.add(a.idx);
      let mapa = asignadosPorTrazo.get(t.orden);
      if (!mapa) {
        mapa = new Map();
        asignadosPorTrazo.set(t.orden, mapa);
      }
      const lbl = numeroRociador(a.tipo);
      const n = lbl ? parseInt(lbl.slice(4), 10) : NaN;
      if (Number.isFinite(n)) {
        mapa.set(a.idx, n);
        usados.add(n);
      } else {
        pendientes.push({ orden: t.orden, idx: a.idx });
      }
    }
  }
  /* Correlativo en orden de recorrido (como renumeraRociadores): los que ya traen #N
   * conservan su número; los que no, reciben el siguiente libre desde 1 en orden de
   * dibujo — así el rango de cada ramal queda ascendente y coincidente con los
   * consecutivos reales del plano. */
  let siguiente = 1;
  for (const p of pendientes) {
    while (usados.has(siguiente)) siguiente++;
    asignadosPorTrazo.get(p.orden)!.set(p.idx, siguiente);
    usados.add(siguiente);
    siguiente++;
  }
  return asignadosPorTrazo;
}
