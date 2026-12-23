/**
 * Chequeos de muros en el cierre RCI (Red Contra Incendio): orientación de un tramo de muro,
 * muro más cercano a un punto y detalle legible del muro culpable («muro vertical a la derecha
 * de ROC-2»). Ej: orientacionMuro([[0, 0], [4000, 200]]) → 'horizontal'.
 */
import { distToPolyline } from '../../lib/shared/geometry';
import { centrosRociadorDe, puntoMasCercanoEnPoli, type RamalRciIn } from './rciFloorGeometry.ts';

/** Guía (línea de dibujo) que puede ser muro (esMuro) para la verificación RCI.
 *  Ej: { esMuro: true, pts: [[0, 0], [4000, 0]] }. */
export type MuroLike = { esMuro?: boolean; pts?: number[][] };

/** Muro de la lista más cercano al punto p (px), o undefined si no hay muros.
 *  Ej: entre un muro a 50 px y otro a 200 px → el de 50 px. */
export function muroMasCercano(p: number[], muros: MuroLike[]): MuroLike | undefined {
  return muros.reduce<MuroLike | undefined>(
    (mejor, g) =>
      !mejor || distToPolyline(p, g.pts as number[][]) < distToPolyline(p, mejor.pts as number[][])
        ? g
        : mejor,
    undefined,
  );
}

/** Orientación de un tramo de muro: horizontal/vertical si un eje domina (≥85 % del largo,
 *  mismo criterio de paralelismo que usa el chequeo), diagonal si ninguno domina.
 *  Ej: [[0,0],[4000,200]] → horizontal · [[0,0],[200,4000]] → vertical. */
export function orientacionMuro(arista: number[][]): 'horizontal' | 'vertical' | 'diagonal' {
  const a = arista[0];
  const b = arista[arista.length - 1];
  const dx = Math.abs(b[0] - a[0]);
  const dy = Math.abs(b[1] - a[1]);
  const l = Math.hypot(dx, dy) || 1;
  if (dx / l >= 0.85) return 'horizontal';
  if (dy / l >= 0.85) return 'vertical';
  return 'diagonal';
}

/** Ubica un muro culpable respecto del ramal: «muro vertical a la derecha de ROC-2». `punto` (extremo del tramo en la DMR; centro del rociador en el mínimo) se nombra tal cual; sin él, la referencia es el rociador más cercano al muro (o la etiqueta).
 *  El lado sale de la orientación del muro: vertical → derecha/izquierda por dx; horizontal → arriba/abajo por dy (en el canvas y crece hacia abajo); diagonal → eje dominante.
 *  Ej: muro a −x de ROC-1 → «… a la izquierda de ROC-1». */
export function describeMuro(
  ramal: RamalRciIn,
  arista: number[][] | undefined,
  punto?: number[],
  tramo?: number[][],
): string | undefined {
  if (!arista || arista.length < 2) return undefined;
  const orient = orientacionMuro(arista);
  let ref = ramal.label || ramal.id || '';
  let refPt: number[] | null = punto ? [punto[0], punto[1]] : null;
  if (refPt) {
    const p = refPt;
    const roc = centrosRociadorDe(ramal).find(
      (c) => Math.hypot(c.pt[0] - p[0], c.pt[1] - p[1]) < 0.5,
    );
    if (roc) ref = roc.lbl;
  } else {
    let mejorD = Infinity;
    for (const c of centrosRociadorDe(ramal)) {
      /* Solo rociadores DEL TRAMO que produjo la medida: si el ramal gira, el más cercano
       * al muro puede estar en otro tramo y el detalle atribuía la distancia a un ROC ajeno. */
      if (tramo && distToPolyline(c.pt, tramo) > 1e-6) continue;
      const d = distToPolyline(c.pt, arista);
      if (d < mejorD) {
        mejorD = d;
        ref = c.lbl;
        refPt = c.pt;
      }
    }
    const ptsRef = tramo ?? ramal.pts;
    if (!refPt && ptsRef && ptsRef.length >= 2) {
      // Sin rociadores en el tramo: la referencia es su punto más cercano al centro del muro.
      const mid = [
        (arista[0][0] + arista[arista.length - 1][0]) / 2,
        (arista[0][1] + arista[arista.length - 1][1]) / 2,
      ];
      refPt = puntoMasCercanoEnPoli(mid, ptsRef).q;
    }
  }
  if (!refPt) return `muro ${orient} de ${ref}`;
  const q = puntoMasCercanoEnPoli(refPt, arista).q;
  const dx = q[0] - refPt[0];
  const dy = q[1] - refPt[1];
  const lado =
    orient === 'vertical'
      ? dx >= 0
        ? 'a la derecha'
        : 'a la izquierda'
      : orient === 'horizontal'
        ? dy >= 0
          ? 'abajo'
          : 'arriba'
        : Math.abs(dx) >= Math.abs(dy)
          ? dx >= 0
            ? 'a la derecha'
            : 'a la izquierda'
          : dy >= 0
            ? 'abajo'
            : 'arriba';
  return `muro ${orient} ${lado} de ${ref}`;
}
