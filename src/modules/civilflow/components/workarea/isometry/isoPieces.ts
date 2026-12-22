/**
 * Piezas de accesorios RCI en la isometría: normaliza las marcas de inicio/fin/cuerpo de cada
 * ramal a piezas con clave estable y deduplica por identidad física (mismo punto + misma
 * función en un plano). Ej: una tee compartida por tres ramales cuenta una sola vez.
 */
import type { IsoRamal } from './geometry';

/** Una pieza de accesorio anclada a un vértice real del ramal. */
export interface PiezaIso {
  /** Identidad física: plano + posición redondeada + código base (dedupe entre ramales). */
  clave: string;
  planId: string;
  nivel: number;
  ramalId: string;
  /** Índice del vértice donde está dibujada. */
  idx: number;
  /** Código base del accesorio (sin consecutivo ni marca NF). */
  codigo: string;
  /** true = descarga (los rociadores con marca NF no fluyen). */
  fluye: boolean;
}

/** Código base: 'rociadorMontanteNF#3' → 'rociadorMontante'. */
const baseDe = (v: string): string => v.split('#')[0].replace(/NF$/, '');

/**
 * Piezas de un ramal (extremo inicial, final y marcas accMedNNN), sin repetir la misma pieza
 * física dentro del ramal. @returns lista en orden de vértice.
 * Ej: accMed {accMed2:'rociador', accMed3:'rociadorNF'} → 2 piezas, la segunda no fluye.
 */
export function piezasRciDeRamal(r: IsoRamal): PiezaIso[] {
  const pts = r.pts || [];
  const out: PiezaIso[] = [];
  const ya = new Set<string>();
  const anade = (raw: string | undefined, idx: number): void => {
    if (!raw || !pts[idx]) return;
    const codigo = baseDe(raw);
    if (!codigo) return;
    const [x, y] = pts[idx];
    const clave = `${r.planId}|${Math.round(x * 10)}|${Math.round(y * 10)}|${codigo}`;
    if (ya.has(clave)) return;
    ya.add(clave);
    out.push({
      clave,
      planId: String(r.planId),
      nivel: r.planNivel,
      ramalId: String(r.id || ''),
      idx,
      codigo,
      fluye: !/NF(?:#|$)/.test(raw),
    });
  };
  anade(r.accesorioInicio, 0);
  anade(r.accesorioFin, pts.length - 1);
  for (const [k, v] of Object.entries(r.accMed || {})) {
    const m = k.match(/^accMed(\d+)$/);
    if (m) anade(v, +m[1]);
  }
  return out;
}
