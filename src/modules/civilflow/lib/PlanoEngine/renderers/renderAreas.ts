import { NETS } from '../PlanoState.ts';
import { rotatedRectCorners } from '../HitTester.ts';
import type { IPlanoEngineCore } from '../PlanoState.ts';
import { anchoTexto } from './measureText.ts';

/** Pinta los Aportes de área (polígonos de radicado por red): relleno translúcido de su color, borde más fuerte si está seleccionada y etiqueta con el área calculada. */
export function renderAreas(ctx: CanvasRenderingContext2D, engine: IPlanoEngineCore): void {
  engine.areas.forEach((a) => {
    if (a.net && engine._hiddenNets.has(a.net)) return;
    if (a.pts.length < 3) return;
    const sel = a.id === engine.selId || engine.multiSel.includes(a.id);
    const pts = a.pts.map((p: number[]) => engine.toCvs(p[0], p[1]));
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.closePath();

    ctx.fillStyle = a.color || 'rgba(0,220,229,0.12)';
    ctx.fill();
    // Rectángulo de fuego definido (ped. usuario): borde rojo discontinuo var(--rci) debajo
    // del borde normal, para ver el estado de la marca a simple vista.
    if (a.esRectFuego) {
      ctx.strokeStyle = '#f87171';
      ctx.setLineDash([8 * (engine.zoom || 1), 5 * (engine.zoom || 1)]);
      ctx.lineWidth = 2.5 * (engine.zoom || 1) * (engine.lineWidthScale || 1);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // PUNTO (orig. usuario): el borde del área seleccionada usa el COLOR DE SU RED (no cyan).
    const netCol = NETS.find((nn) => nn.id === a.net)?.col || '#00dce5';
    ctx.strokeStyle = sel
      ? netCol
      : (a.color || 'rgba(0,220,229,0.5)').replace('0.2', '0.7').replace('33', 'aa');
    ctx.lineWidth = (sel ? 2.5 : 1.5) * engine.zoom * (engine.lineWidthScale || 1);
    ctx.setLineDash(sel ? [] : []);
    ctx.stroke();
    ctx.setLineDash([]);

    pts.forEach((p) => {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    });
    a._polyBox = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };

    // PUNTO 5 (orig. usuario): manijas en los VÉRTICES del área seleccionada — arrastrar una
    // esquina redimensiona (handleMouseDown detecta el vértice y lanza areaPtDrag).
    if (sel) {
      // PUNTO (orig. usuario): las esquinas también del color de la red.
      for (const [idx, p] of pts.entries()) {
        const activo = engine.areaPtDrag?.id === a.id && engine.areaPtDrag.idx === idx;
        ctx.beginPath();
        ctx.arc(p.x, p.y, activo ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fillStyle = activo ? '#fff' : netCol;
        ctx.fill();
        ctx.strokeStyle = '#0d1117';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    const lx = engine.toCvs(a.labelX, a.labelY);

    if (a.label || a.areaM2) {
      ctx.save();
      ctx.translate(lx.x, lx.y);
      const aAngle = ((a.labelAngle || 0) * Math.PI) / 180;
      ctx.rotate(aAngle);
      const displayLabel = a.label || '';
      const areaLabel = a.areaM2 ? `${a.areaM2} m²` : '';
      const aFs = engine.mm2cvs(engine.MM.lblName * engine.labelScaleM);
      const aFsSub = engine.mm2cvs(engine.MM.lblInfo * engine.labelScaleM);
      ctx.font = `bold ${aFs}px Geist, monospace`;
      const tw = Math.max(anchoTexto(ctx, displayLabel), anchoTexto(ctx, areaLabel));
      const aBoxW = tw + 10,
        aBoxH = areaLabel ? aFs + aFsSub + 10 : aFs + 8;
      const {
        corners: aCorners,
        minX,
        minY,
        maxX,
        maxY,
      } = rotatedRectCorners(lx.x, lx.y - 16 + aBoxH / 2, aBoxW, aBoxH, aAngle, 2);
      a._labelBox = {
        cx: lx.x,
        cy: lx.y - 16 + aBoxH / 2,
        w: aBoxW,
        h: aBoxH,
        angle: aAngle,
        minX,
        minY,
        maxX,
        maxY,
        corners: aCorners,
      };
      // Deliberadamente ya no se pinta fondo — las etiquetas antes se apoyaban sobre una placa
      // blanca sólida; ahora se leen directamente sobre lo que haya debajo, según petición explícita.
      ctx.fillStyle = '#000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (displayLabel) ctx.fillText(displayLabel, 0, areaLabel ? -aFsSub / 2 - 2 : 0);
      if (areaLabel) {
        ctx.font = `bold ${aFsSub}px Geist, monospace`;
        ctx.fillStyle = '#333';
        ctx.fillText(areaLabel, 0, displayLabel ? aFs / 2 + 2 : 0);
      }
      ctx.restore();
    } else {
      a._labelBox = undefined;
    }

    if (sel && pts.length >= 2) {
      const firstC = pts[0];
      const secondC = pts[1];
      const adx = secondC.x - firstC.x,
        ady = secondC.y - firstC.y;
      const alen = Math.hypot(adx, ady);
      if (alen > 2) {
        const unx = adx / alen,
          uny = ady / alen;
        const arrowR = 10 * engine.zoom;
        const cx = firstC.x - unx * arrowR * 0.3;
        const cy = firstC.y - uny * arrowR * 0.3;
        ctx.save();
        ctx.fillStyle = '#FFEB3B';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1.5 * engine.zoom * (engine.lineWidthScale || 1);
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 6 * engine.zoom;
        ctx.beginPath();
        ctx.moveTo(cx + unx * arrowR, cy + uny * arrowR);
        ctx.lineTo(cx + uny * arrowR * 0.5, cy - unx * arrowR * 0.5);
        ctx.lineTo(cx - uny * arrowR * 0.5, cy + unx * arrowR * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  });
}

/** El área EN CURSO (mientras el usuario traza sus vértices): relleno vivo del color de la red activa con lo puesto hasta ahora. */
export function renderActiveArea(ctx: CanvasRenderingContext2D, engine: IPlanoEngineCore): void {
  if (!engine.activeArea || engine.activeArea.pts.length < 1) return;
  const pts = engine.activeArea.pts.map((p: number[]) => engine.toCvs(p[0], p[1]));
  const col = NETS.find((n) => n.id === engine.activeNet)?.col || '#00dce5';

  ctx.save();
  ctx.fillStyle = col + '22';
  ctx.strokeStyle = col;
  ctx.lineWidth = 2 * engine.zoom * (engine.lineWidthScale || 1);
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  if (pts.length >= 3) {
    ctx.closePath();
    ctx.fill();
  }
  ctx.stroke();
  ctx.setLineDash([]);

  pts.forEach((p, idx) => {
    ctx.fillStyle = idx === 0 ? '#fff' : col;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4 * engine.zoom, 0, Math.PI * 2);
    ctx.fill();
  });

  if (pts.length >= 1) {
    let mp = engine.toPlane(engine.mouseX, engine.mouseY);
    const last = engine.activeArea.pts[engine.activeArea.pts.length - 1];
    if (engine.snapMode) mp = engine.snapAngle(last[0], last[1], mp.x, mp.y);
    const mc = engine.toCvs(mp.x, mp.y);
    ctx.strokeStyle = col + '88';
    ctx.lineWidth = 2 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    ctx.lineTo(mc.x, mc.y);
    if (pts.length >= 2) {
      ctx.lineTo(pts[0].x, pts[0].y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    const first = engine.activeArea.pts[0];
    const distFirst = Math.hypot(mp.x - first[0], mp.y - first[1]);
    const SNAP_CLOSE = 12 / engine.zoom;
    if (engine.activeArea.pts.length >= 3 && distFirst < SNAP_CLOSE) {
      const fc = engine.toCvs(first[0], first[1]);
      ctx.strokeStyle = '#22D3EE';
      ctx.lineWidth = 2 * engine.zoom * (engine.lineWidthScale || 1);
      ctx.beginPath();
      ctx.arc(fc.x, fc.y, 10 * engine.zoom, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(34,211,238,0.25)';
      ctx.fill();
    }
  }

  ctx.restore();
}
