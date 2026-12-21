// Pure geometry helpers for a connected RCI (Red Contra Incendio) ramal row:
// connection side resolution, real sprinkler arc positions and delivery turn check.
// Extracted from connectedRows.ts (stage 9.x) with no behavior change.
import type { RawElement } from '../../drawingSyncTypes.ts';
import {
  UMBRAL_GIRO,
  accesoriosDe,
  anguloEntre,
  dirSalidaTronco,
  lonSeg,
  masCercanoEnPolilinea,
  totalPxDe,
} from './puras.ts';
import type { DerivacionPiso } from './floorDrawingInput.ts';
import type { Punto, TrazoDib, TramoTronco } from './types.ts';

/** Decides whether the ramal connects at its end point B (`pts[last]`) or start point A (`pts[0]`).
 *  Ej: derivación final entrando por A -> `false`; ramal suelto con `fin='B'` -> `true`. */
export function resolverExtremoConexion({
  t,
  llegadaFinal,
  deriv,
  conecta,
  nombrePropioDe,
  posMont,
  troncoPos,
}: {
  t: TrazoDib;
  llegadaFinal: boolean;
  deriv: DerivacionPiso | null;
  conecta: { pos: number; punto: Punto } | undefined;
  nombrePropioDe: (el: RawElement, esIni: boolean) => string;
  posMont: Punto;
  troncoPos: readonly TramoTronco[];
}): boolean {
  if (llegadaFinal && deriv) return !deriv.esA;
  if (conecta) {
    const dA = Math.hypot(t.a.x - conecta.punto.x, t.a.y - conecta.punto.y);
    const dB = Math.hypot(t.b.x - conecta.punto.x, t.b.y - conecta.punto.y);
    return dB <= dA;
  }
  const nombreIni = nombrePropioDe(t.el, true);
  const nombreFin = nombrePropioDe(t.el, false);
  if (!!nombreFin !== !!nombreIni) return !!nombreFin;
  const distRed = (p: Punto): number =>
    Math.min(
      Math.hypot(p.x - posMont.x, p.y - posMont.y),
      ...troncoPos.map((x) => masCercanoEnPolilinea(p, x.t.el.pts || []).dist),
    );
  return distRed(t.b) < distRed(t.a);
}

/** Measures arc positions (m) of flowing sprinklers from the tip (opposite to connection).
 *  Returns `undefined` when length is non-positive or count mismatches `t.roci`.
 *  Ej: ramal de 6 m con rociadores a 2 m y 5 m desde A, conectado en B -> `[2, 5]`. */
export function posicionesRociadoresEnArco(t: TrazoDib, esB: boolean): number[] | undefined {
  if (t.L <= 0) return undefined;
  const pts = t.el.pts || [];
  const mPorPx = t.L / totalPxDe(pts);
  const arcoDe0 = (idx: number): number => {
    let acc = 0;
    for (let i = 0; i < idx; i++) acc += lonSeg(pts, i);
    return acc * mPorPx;
  };
  const fluPorIdx = new Map<number, number>();
  for (const a of accesoriosDe(t.el)) {
    if (/rociador/i.test(a.tipo) && !/NF/.test(a.tipo) && !fluPorIdx.has(a.idx))
      fluPorIdx.set(a.idx, a.idx);
  }
  const posDib = [...fluPorIdx.values()]
    .map((idx) => (esB ? arcoDe0(idx) : t.L - arcoDe0(idx)))
    .sort((x, y) => x - y);
  if (t.roci < 1 || posDib.length !== t.roci) return undefined;
  return posDib;
}

/** Returns whether an incoming ramal turns beyond `UMBRAL_GIRO` when meeting the trunk
 *  (adds 1 automatic tee when none is drawn at the vertex).
 *  Ej: llegada perpendicular (90°) al tronco -> `true`; colineal (0°) -> `false`. */
export function giraEnEntrega({
  pts,
  esB,
  esLlegada,
  conecta,
  troncoPos,
}: {
  pts: ReadonlyArray<readonly number[]>;
  esB: boolean;
  esLlegada: boolean;
  conecta: { pos: number; punto: Punto } | undefined;
  troncoPos: readonly TramoTronco[];
}): boolean {
  if (esLlegada || !conecta) return false;
  const dirSal = dirSalidaTronco(troncoPos as TramoTronco[], conecta.pos);
  if (!dirSal) return false;
  const dirEnt = esB
    ? {
        x: pts[pts.length - 1][0] - pts[pts.length - 2][0],
        y: pts[pts.length - 1][1] - pts[pts.length - 2][1],
      }
    : { x: pts[0][0] - pts[1][0], y: pts[0][1] - pts[1][1] };
  return anguloEntre(dirEnt.x, dirEnt.y, dirSal.x, dirSal.y) > UMBRAL_GIRO;
}
