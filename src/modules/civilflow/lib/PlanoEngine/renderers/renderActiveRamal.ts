import { NETS } from '../PlanoState.ts';
import { snapTributaryToPadre45Deg } from '../PlanoEngineDrawing.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';
import { drawRamalPath } from './drawRamalPath.ts';
import { indiceFrame } from './frameIndex.ts';

/** Memo de snapCandidates del trazo activo (un dibujo a la vez): lista cacheada por firma.
 *  WeakMap por MOTOR (no singleton de módulo): dos visores vivos no se pisan el cache. */
const snapMemo = new WeakMap<object, { firma: number; net: string; lista: PlanoRamal[] }>();

/** Pinta el ramal EN EDICIÓN (el que está siendo trazado o arrastrado) con su color de red,
 *  puntos de control y cota en vivo. Ej: mientras dibujas RAF1, este render muestra la
 *  polilínea que sigue al cursor antes de confirmar. */
export function renderActiveRamal(ctx: CanvasRenderingContext2D, engine: IPlanoEngineCore): void {
  if (!engine.activeRamal) return;
  const ar = engine.activeRamal;
  const net = NETS.find((n) => n.id === ar.net);
  const col = net ? net.col : '#e2e2e8';

  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = 2 * engine.zoom * (engine.lineWidthScale || 1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (ar.pts.length > 1) {
    drawRamalPath(ctx, ar.pts, engine, col);
  }

  ar.pts.forEach((pt: number[], idx: number) => {
    const px = pt[0],
      py = pt[1];
    const c = engine.toCvs(px, py);
    ctx.save();
    ctx.fillStyle = idx === 0 ? '#fff' : col;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 4 * engine.zoom, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  const first = ar.pts[0];
  const last = ar.pts[ar.pts.length - 1];
  let mp = engine.toPlane(engine.mouseX, engine.mouseY);
  const origMp = { x: mp.x, y: mp.y };

  let snapped = false;

  if (engine.snapMode) {
    mp = engine.snapAngle(last[0], last[1], mp.x, mp.y, ar.net, ar.tipo);
  }

  // Indicador de conexión (ítem 16): círculo cyan punteado cuando el cursor está lo bastante
  // cerca de un elemento existente para conectarse — ramales/tributarios (vértice o cuerpo,
  // vía snapToExisting o el snap 45° al padre) o bajantes. Mismo estilo que el indicador que
  // ya existía para bajantes, ahora unificado para toda conexión posible.
  const connCircle = (cx: number, cy: number, r: number) => {
    ctx.strokeStyle = '#22D3EE';
    ctx.lineWidth = 2 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(34,211,238,0.15)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };

  // snapCandidates constante por (geometría, red): los 2 filters eran O(2n) por mousemove
  // durante todo el dibujo. El memo vive a nivel módulo (un solo trazo activo a la vez).
  const indiceF = indiceFrame(engine);
  let snapCache = snapMemo.get(engine as object);
  if (!snapCache || snapCache.firma !== indiceF.firma || snapCache.net !== ar.net) {
    snapCache = {
      firma: indiceF.firma,
      net: ar.net,
      lista: engine.ramales.filter(
        (r) => r.net === ar.net || (ar.net === 'vent' && r.net === 'san'),
      ),
    };
    snapMemo.set(engine as object, snapCache);
  }
  const snapCandidates = snapCache.lista;
  for (const r of snapCandidates) {
    if (r.id === ar.id) continue;
    // Igual que el trazo real: un ramal no pega a tributarios (evita el círculo
    // cyan de conexión sobre un tributario que luego finishRamal rechaza).
    if (ar.tipo === 'ramal' && r.tipo === 'tributario') continue;
    let segSp = null;
    if (engine.snapMode) {
      segSp = snapTributaryToPadre45Deg(mp.x, mp.y, last[0], last[1], r.pts, 20 / engine.zoom);
    } else {
      segSp = engine._snapToSegment(mp.x, mp.y, r.pts, 20 / engine.zoom);
    }
    if (segSp) {
      mp = segSp;
      snapped = true;
      const sc = engine.toCvs(mp.x, mp.y);
      connCircle(sc.x, sc.y, 4 * engine.zoom);
      break;
    }
  }

  if (!snapped) {
    const sp = engine.snapToExisting(mp.x, mp.y, ar.net, ar.tipo);
    if (sp) {
      mp = sp;
      const sc = engine.toCvs(mp.x, mp.y);
      connCircle(sc.x, sc.y, 4 * engine.zoom);
    }
  }

  const bajThresh = 20 / engine.zoom;
  const nearBaj = engine.bajantes.find((b) => {
    if (engine._hiddenNets.has(b.net) || b.net !== ar.net) return false;
    const disp = b.desplazamientos?.[engine.nivelActual?.label ?? ''] || {};
    return (
      Math.hypot(origMp.x - (b.x + (disp.dx || 0)), origMp.y - (b.y + (disp.dy || 0))) < bajThresh
    );
  });
  if (nearBaj) {
    const disp = nearBaj.desplazamientos?.[engine.nivelActual?.label ?? ''] || {};
    const bx = nearBaj.x + (disp.dx || 0);
    const by = nearBaj.y + (disp.dy || 0);
    mp = { x: bx, y: by };
    snapped = true;
    const bc = engine.toCvs(bx, by);
    connCircle(bc.x, bc.y, 5 * engine.zoom);
  }

  const distFirst = Math.hypot(mp.x - first[0], mp.y - first[1]);
  const SNAP_CLOSE = 12 / engine.zoom;
  if (ar.pts.length >= 3 && distFirst < SNAP_CLOSE) {
    const fc = engine.toCvs(first[0], first[1]);
    ctx.strokeStyle = '#22D3EE';
    ctx.lineWidth = 2 * engine.zoom * (engine.lineWidthScale || 1);
    ctx.beginPath();
    ctx.arc(fc.x, fc.y, 4 * engine.zoom, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(34,211,238,0.25)';
    ctx.beginPath();
    ctx.arc(fc.x, fc.y, 4 * engine.zoom, 0, Math.PI * 2);
    ctx.fill();
    mp = { x: first[0], y: first[1] };
  }

  const lc = engine.toCvs(last[0], last[1]);
  const mc = engine.toCvs(mp.x, mp.y);

  ctx.strokeStyle = col + '88';
  ctx.lineWidth = 2 * engine.zoom * (engine.lineWidthScale || 1);
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(lc.x, lc.y);
  ctx.lineTo(mc.x, mc.y);
  ctx.stroke();
  ctx.setLineDash([]);

  const segPx = Math.hypot(mp.x - last[0], mp.y - last[1]);
  const segM = +engine.pxToM(segPx).toFixed(2);
  const deg = (Math.atan2(mp.y - last[1], mp.x - last[0]) * 180) / Math.PI;
  const cursorLabel = `${segM} m  ${Math.round(((deg % 360) + 360) % 360)}°`;
  ctx.font = `${engine.mm2cvs(engine.MM.coord * engine.labelScaleM)}px Geist, monospace`;
  const tw = ctx.measureText(cursorLabel).width;
  ctx.fillStyle = 'rgba(17,19,23,0.82)';
  ctx.fillRect(mc.x + 12, mc.y - 18, tw + 8, 16);
  ctx.fillStyle = '#e2e2e8';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(cursorLabel, mc.x + 16, mc.y - 10);

  ctx.restore();
}
