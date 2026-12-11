/**
 * Cálculo de las PIEZAS del tronco entre nudos (M-02b, revisión 2026-12-11): cortes en las
 * posiciones de nudo, reparto de accesorios por posición (con dedupe de la unión repetida
 * en ambos trazos del quiebre), ids ESTABLES por trazo ancla + ordinal de corte, y la
 * fusión de la primera pieza sin nudo sobre la primera útil. Solo cálculo: no registra
 * nudos ni claves (eso queda en el pipeline, que posee los registros vivos).
 * Ej: tronco t1+t2 con nudo en la unión → piezas T1='…t1' (fusionada) y T2='…t2'.
 */
import type { PiezaTronco, TramoTronco } from './types.ts';
import {
  RE_CODO45,
  RE_CODO90,
  RE_TEE,
  contarAcc,
  idxDePos,
  lonSeg,
  totalPxDe,
  troncoQueAloja,
} from './puras.ts';

export interface ArgsPiezasTronco {
  troncoPos: readonly TramoTronco[];
  /** Nudos ya registrados: sus posiciones definen los cortes (solo lectura). */
  nudos: readonly { pos: number }[];
  letrasDePos: ReadonlyMap<string, string>;
  letraDeriv: string;
  /** Longitud total del tronco (m): el corte final de la cadena. */
  totalTronco: number;
}

/**
 * Calcula las piezas del tronco y las útiles (con la primera fusionada si aplica).
 * @param args - Tronco posicionado, nudos/cortes y letras por posición.
 * @returns Todas las piezas y las útiles (las que tienen nudo de inicio, o todas si no hay).
 */
export function calcularPiezasTronco(args: ArgsPiezasTronco): {
  piezas: PiezaTronco[];
  piezasUtiles: PiezaTronco[];
} {
  const { troncoPos, nudos, letrasDePos, letraDeriv, totalTronco } = args;
  const cortes: number[] = [0];
  for (const n of nudos) cortes.push(n.pos);
  cortes.push(totalTronco);
  cortes.sort((x, y) => x - y); // los nudos del conector pueden caer a mitad del tronco
  const posiciones: number[] = [];
  for (const c of cortes)
    if (!posiciones.length || c - posiciones[posiciones.length - 1] > 1e-9) posiciones.push(c);

  /* Posición (m en el tronco) de cada accesorio de los trazos del tronco, para repartirlos. */
  const accTronco: { pos: number; tipo: string }[] = [];
  for (const x of troncoPos) {
    const pts = x.t.el.pts || [];
    const totalPx = totalPxDe(pts);
    let lon = 0;
    let iV = 0;
    const ordenados = x.t.acc.toSorted((p, q) => p.idx - q.idx);
    for (const a of ordenados) {
      while (iV < a.idx && iV < pts.length - 1) {
        lon += lonSeg(pts, iV);
        iV++;
      }
      const fracA = lon / totalPx;
      accTronco.push({ pos: x.o + (x.remotoEsA ? fracA : 1 - fracA) * x.t.L, tipo: a.tipo });
    }
  }
  accTronco.sort((p, q) => p.pos - q.pos);
  /* Una MISMA unión física puede venir DOS veces (el motor estampa el codo de esquina en los
   * extremos de AMBOS trazos del quiebre): dedupe por posición — un accesorio por punto, sin
   * contar dos veces la misma unión al repartir entre piezas. */
  const accUnicos: { pos: number; tipo: string }[] = [];
  for (const a of accTronco) {
    if (!accUnicos.some((b) => Math.abs(b.pos - a.pos) < 1e-6)) accUnicos.push(a);
  }

  /* Ids de piezas ESTABLES al recalcular: derivados del trazo ancla + la POSICIÓN del corte
   * (ordinal del corte dentro del trazo, sobre la lista ordenada de cortes — cada corte se
   * registra en el ancla de la pieza que TERMINA en él, la misma regla del bucle de abajo),
   * nunca de un contador de enumeración. Mismo dibujo → mismos ids (extraer 2 veces = mismas
   * filas). Ej: tronco t1+t2 con nudo B en la unión → T1='…t1' y T2='…t2'. */
  const cortesDeTrazo = new Map<string, number[]>();
  for (let i = 0; i < posiciones.length - 1; i++) {
    const posFin = posiciones[i + 1];
    const alojFin = troncoQueAloja(troncoPos, posFin, true);
    const alojIni = troncoQueAloja(troncoPos, posiciones[i], false);
    const ancla = (alojIni || alojFin)?.t;
    if (!ancla) continue;
    const lista = cortesDeTrazo.get(ancla.id) || [];
    lista.push(posFin);
    cortesDeTrazo.set(ancla.id, lista);
  }

  const piezas: PiezaTronco[] = [];
  let ptr = 0;
  for (let i = 0; i < posiciones.length - 1; i++) {
    const posIni = posiciones[i],
      posFin = posiciones[i + 1];
    const accs: { tipo: string }[] = [];
    while (ptr < accUnicos.length && accUnicos[ptr].pos < posIni - 1e-9) ptr++;
    for (let k = ptr; k < accUnicos.length && accUnicos[k].pos < posFin - 1e-9; k++)
      accs.push(accUnicos[k]);
    const alojFin = troncoQueAloja(troncoPos, posFin, true);
    const alojIni = troncoQueAloja(troncoPos, posiciones[i], false);
    const trazoAncla = (alojIni || alojFin || { t: null }).t;
    if (!trazoAncla) continue;
    const cortesAncla = cortesDeTrazo.get(trazoAncla.id) || [];
    const kCorte = cortesAncla.findIndex((c) => Math.abs(c - posFin) < 1e-9);
    piezas.push({
      id: kCorte <= 0 ? trazoAncla.id : `${trazoAncla.id}#${kCorte + 1}`,
      posIni,
      posFin,
      de: letrasDePos.get(posIni.toFixed(4)) || null,
      a: letrasDePos.get(posFin.toFixed(4)) || letraDeriv,
      c45: contarAcc(accs, RE_CODO45),
      c90: contarAcc(accs, RE_CODO90),
      teeDib: contarAcc(accs, RE_TEE),
      trazoFin: alojFin ? alojFin.t : null,
      idxFin: alojFin ? idxDePos(alojFin, posFin) : 0,
    });
  }
  const piezasUtiles = piezas.filter((p) => p.de !== null);
  /* Sin NINGÚN nudo (ningún ramal toca la red): la pieza del tronco tampoco se pierde —
   * sale como fila T con de vacío y la exporta el aviso de computeRed, no un descarte. */
  if (!piezasUtiles.length && piezas.length) piezasUtiles.push(...piezas);
  if (piezasUtiles.length && piezas.length && piezasUtiles[0] !== piezas[0]) {
    piezasUtiles[0].posIni = piezas[0].posIni;
    piezasUtiles[0].c45 += piezas[0].c45;
    piezasUtiles[0].c90 += piezas[0].c90;
    piezasUtiles[0].teeDib += piezas[0].teeDib;
  }
  return { piezas, piezasUtiles };
}
