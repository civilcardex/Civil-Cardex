/**
 * Símbolos de accesorios RCI sobre la isometría: rociadores (llenos si fluyen), válvulas y
 * especiales (círculo con el código), soportes y riostras (aro + barra) anclados al vértice
 * real del ramal y orientados por la tangente proyectada. Ej: un rociador NF se pinta hueco.
 */
import type { IsoRamal } from '../geometry';
import { piezasRciDeRamal } from '../isoPieces';

/** Proyecta un punto del plano (px de dibujo) del piso a pantalla. */
type Proyecta = (p: number[], nivel: number) => { sx: number; sy: number };

/** Familia visual de un código de accesorio. */
function familia(codigo: string): 'roc' | 'soporte' | 'valvula' {
  if (/^rociador/i.test(codigo)) return 'roc';
  if (/^(colgante|riostra)/i.test(codigo)) return 'soporte';
  return 'valvula';
}

/**
 * Pinta los accesorios de todos los ramales RCI visibles. Sin filtros por familia todavía:
 * solo respeta el filtro de pisos de la isometría.
 */
export function pintaAccesoriosRciIso(args: {
  ctx: CanvasRenderingContext2D;
  ramales: IsoRamal[];
  pisosVisibles: Set<number> | null;
  proyecta: Proyecta;
}): void {
  const { ctx, ramales, pisosVisibles, proyecta } = args;
  const vistos = new Set<string>();
  for (const r of ramales) {
    if (pisosVisibles && !pisosVisibles.has(r.planNivel)) continue;
    const pts = r.pts || [];
    if (pts.length < 2) continue;
    for (const p of piezasRciDeRamal(r)) {
      if (vistos.has(p.clave)) continue;
      vistos.add(p.clave);
      const c = proyecta(pts[p.idx], r.planNivel);
      const a = proyecta(pts[Math.max(0, p.idx - 1)], r.planNivel);
      const b = proyecta(pts[Math.min(pts.length - 1, p.idx + 1)], r.planNivel);
      let tx = b.sx - a.sx,
        ty = b.sy - a.sy;
      const n = Math.hypot(tx, ty);
      if (n < 1e-6) {
        tx = 1;
        ty = 0;
      } else {
        tx /= n;
        ty /= n;
      }
      const fam = familia(p.codigo);
      ctx.save();
      ctx.strokeStyle = '#111';
      ctx.fillStyle = '#111';
      ctx.lineWidth = 1.2;
      if (fam === 'roc') {
        ctx.beginPath();
        ctx.arc(c.sx, c.sy, 3.5, 0, Math.PI * 2);
        if (p.fluye) {
          ctx.fill();
        } else {
          ctx.fillStyle = '#fff';
          ctx.fill();
          ctx.stroke();
        }
      } else if (fam === 'soporte') {
        /* Aro sobre el tubo + barra perpendicular (colgante) o diagonal (riostra). */
        ctx.beginPath();
        ctx.arc(c.sx, c.sy, 2.4, 0, Math.PI * 2);
        ctx.stroke();
        const largo = /^colgante/i.test(p.codigo) ? 9 : 7;
        const dx = -ty * largo,
          dy = tx * largo;
        ctx.beginPath();
        ctx.moveTo(c.sx - dx, c.sy - dy);
        ctx.lineTo(c.sx + dx, c.sy + dy);
        ctx.stroke();
        if (/^riostra/i.test(p.codigo)) {
          ctx.beginPath();
          ctx.moveTo(c.sx - dx, c.sy - dy);
          ctx.lineTo(c.sx - dx * 0.4 + tx * 4, c.sy - dy * 0.4 + ty * 4);
          ctx.stroke();
        }
      } else {
        /* Válvula/especial: círculo pequeño con el código (máx. 3 letras). */
        const cod = p.codigo.slice(0, 3).toUpperCase();
        ctx.beginPath();
        ctx.arc(c.sx, c.sy, 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#111';
        ctx.font = '600 6px Geist,monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cod, c.sx, c.sy);
      }
      ctx.restore();
    }
  }
}
