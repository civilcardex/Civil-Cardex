import { distToSegment } from '../../lib/shared/geometry';
import { fmtPulg } from '../formatUtils.ts';
import { diamPulgFromLabel } from '../diamInchesFromLabel.ts';
import type { RamalDibujo, TribDibujo } from './collection';

/** Determina dónde hace falta una reducción al unir tubos. Ej: una tee que conecta dos diámetros distintos requiere
 * revisar cada brazo. Nomenclatura (misma que la Y): se muestra el diámetro de CADA ramal que compone la tee —
 * Principal₁×Principal₂×Derivación. La derivación es el ramal cuyo extremo toca el punto del marcador y NO es
 * colineal con el host (tee en 90° o 45°); el segundo brazo de la línea es la continuación colineal del host
 * (reducción) o el propio host si no hay reducción. Sin derivación se cae a una sola medida. La suma (addAcc)
 * queda en el llamador. */
export function etiquetaDeTee(
  mainDiamStr: string,
  pt: number[] | undefined,
  host: { id: string; pts: number[][] },
  contexto: {
    pulgById: Record<string, number>;
    tribDrawing: TribDibujo[];
    drawingRamales: RamalDibujo[];
  },
): string {
  const { pulgById, tribDrawing, drawingRamales } = contexto;
  let branchDiam = '';
  let contDiam = '';
  if (pt && host.pts.length >= 2) {
    const diamOf = (child: { id: string; diametro: string; planId: string }) =>
      fmtPulg(
        diamPulgFromLabel(child.diametro) ||
          pulgById[child.id] ||
          pulgById[`${child.id}-${child.planId}`] ||
          0,
      );
    // Dirección del host en el punto del marcador (el signo es irrelevante: se usa |dot|).
    let hdx = 0;
    let hdy = 0;
    for (let i = 0; i < host.pts.length - 1; i++) {
      const [ax, ay] = host.pts[i];
      const [bx, by] = host.pts[i + 1];
      if (distToSegment(pt, [ax, ay], [bx, by]) < 0.5) {
        hdx = bx - ax;
        hdy = by - ay;
        break;
      }
    }
    if (hdx === 0 && hdy === 0) {
      hdx = host.pts[1][0] - host.pts[0][0];
      hdy = host.pts[1][1] - host.pts[0][1];
    }
    const hLen = Math.hypot(hdx, hdy);
    const holders: {
      cont: { d: number; diam: string } | null;
      branch: { d: number; diam: string } | null;
    } = { cont: null, branch: null };
    const consider = (
      child: { pts: number[][]; id: string; diametro: string; planId: string },
      diamStr: string,
    ) => {
      if (!diamStr || diamStr === '—') return;
      for (const e of [child.pts[0], child.pts[child.pts.length - 1]]) {
        const d = Math.hypot(e[0] - pt[0], e[1] - pt[1]);
        if (d >= 1) continue;
        const [ea, eb] =
          e === child.pts[0]
            ? [child.pts[1], child.pts[0]]
            : [child.pts[child.pts.length - 2], child.pts[child.pts.length - 1]];
        const cDx = eb[0] - ea[0];
        const cDy = eb[1] - ea[1];
        const cLen = Math.hypot(cDx, cDy);
        if (cLen <= 0.1 || hLen <= 0.1) continue;
        const dot = Math.abs((hdx / hLen) * (cDx / cLen) + (hdy / hLen) * (cDy / cLen));
        if (dot >= 0.9) {
          // Colineal con el host: es la CONTINUACIÓN de la línea (reducción), no la
          // derivación — se usa como segundo brazo del diámetro.
          if (!holders.cont || d < holders.cont.d) holders.cont = { d, diam: diamStr };
        } else if (!holders.branch || d < holders.branch.d) {
          holders.branch = { d, diam: diamStr };
        }
      }
    };
    // El brazo de una tee es casi siempre un tributario (AF/AC) — se escanea primero para
    // que gane en empates de distancia; entre todos gana el extremo más cercano al marcador.
    for (const child of tribDrawing) {
      if (child.id === host.id) continue;
      consider(child, diamOf(child));
    }
    for (const child of drawingRamales) {
      if (child.id === host.id) continue;
      consider(child, diamOf(child));
    }
    branchDiam = holders.branch ? holders.branch.diam : '';
    contDiam = holders.cont ? holders.cont.diam : '';
  }
  if (branchDiam) return `${mainDiamStr}×${contDiam || mainDiamStr}×${branchDiam}`;
  return mainDiamStr;
}
