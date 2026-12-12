import type { PlanoBajante } from '../PlanoState.ts';

/** Recorta solo la copia de dibujo del extremo idx al borde de la caja de 100 cm (san
 * (Sanitaria)/ll (Lluvias)) que nombran ini/fin; sin caja no toca nada. Ej: el ini que sobresale
 * queda detenido en el borde del cuadro; con soloSiSale (el fin), un extremo ya dentro del
 * cuadro se respeta tal cual y solo se recorta si sobresale. */
export function recortaRamalABordeCaja(
  pts: number[][],
  idx: number,
  code: string | undefined,
  soloSiSale: boolean,
  bajantes: PlanoBajante[],
  half: number,
): void {
  if (!code) return;
  const caja = bajantes.find(
    (b) => (b.code === code || b.id === code) && (b.tipo === 'caja_san' || b.tipo === 'caja_ll'),
  );
  if (!caja || caja.x == null || caja.y == null) return;
  const other = pts[idx === 0 ? 1 : pts.length - 2];
  if (soloSiSale) {
    // ENTRADA sin salida (orig. usuario 2026-09-18): extremo DENTRO del cuadro → el trazo
    // se dibuja hasta donde el usuario lo dejó (la caja es solo trazo, se ve a través).
    // Si SOBRESALE (entra y sale del cuadro), el extremo se recorta al borde por donde
    // cruza, a lo largo del propio segmento. El extremo que SALE de la caja (pts[0], ini)
    // sigue recortándose siempre (PUNTO 1).
    const e = pts[idx];
    if (Math.abs(e[0] - caja.x) <= half && Math.abs(e[1] - caja.y) <= half) return;
    const oLen = Math.hypot(e[0] - other[0], e[1] - other[1]);
    if (oLen < 0.001) return;
    const ux = (e[0] - other[0]) / oLen;
    const uy = (e[1] - other[1]) / oLen;
    let sExit = Infinity;
    if (Math.abs(ux) > 1e-9) {
      const s = (caja.x + Math.sign(ux) * half - other[0]) / ux;
      const py = other[1] + uy * s;
      if (s > 0.01 && s < oLen && Math.abs(py - caja.y) <= half + 0.01) sExit = s;
    }
    if (Math.abs(uy) > 1e-9) {
      const s = (caja.y + Math.sign(uy) * half - other[1]) / uy;
      const px = other[0] + ux * s;
      if (s > 0.01 && s < oLen && Math.abs(px - caja.x) <= half + 0.01 && s < sExit) sExit = s;
    }
    if (!isFinite(sExit)) return;
    pts[idx] = [other[0] + ux * sExit, other[1] + uy * sExit];
    return;
  }
  const dx = other[0] - caja.x;
  const dy = other[1] - caja.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return;
  const t = half / Math.max(Math.abs(dx) / len, Math.abs(dy) / len);
  pts[idx] = [caja.x + (dx / len) * t, caja.y + (dy / len) * t];
}
