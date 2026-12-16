/** Encuadre puro de la isometría: convierte píxeles de plano a coordenadas iso y calcula el zoom/desplazamiento que encuadra lo visible, sin tocar el lienzo.
 * Ej: RAF1 con 2 lavamanos a 96 px del origen -> 3.81 unidades iso; sin puntos visibles -> null y la cámara queda como estaba. */
import { splitPtr } from '../../../utils/keys.ts';
import { ISO_SCALE, project, type IsoBajante, type IsoRamal, type ProjPt } from './geometry.ts';
import { bajanteVisible } from './painters/networks.ts';
import type { PlanItem } from '../../../context/PlansContext.tsx';

/** Lo único que la conversión a iso necesita de cada plano confirmado: su id, nivel, escala y origen en píxeles. */
export interface IsoCoordPlan {
  id: number;
  nivel: number | null;
  scale: number;
  origen?: { x_px: number; y_px: number } | null;
}

/** Entradas explícitas de la conversión a iso: planos confirmados, escala/origen leídos por nivel y tamaño de cada lámina rasterizada ({w, h} en píxeles de imagen). */
export interface IsoCoordsInput {
  confirmedPlanos: readonly IsoCoordPlan[];
  readScaleMap?: Record<number, number>;
  readOrigenMap?: Record<number, { x_px: number; y_px: number }>;
  planImages?: ReadonlyMap<number, { w: number; h: number }>;
}

/** Convierte px de plano a unidades iso: resta el origen (px) del piso, pasa a metros con scaleM (escala metros por pixel) y multiplica por 150 (1 m = 150 unidades iso, ISO_SCALE).
 * Ej: 96 px desde el origen con scaleM 0.01 m/px -> 0.0254 m -> 3.81 unidades iso. Única ruta de coordenadas de fitView, pintor y selección. */
export function getIsoCoords(
  px: number,
  py: number,
  nivel: number,
  input: IsoCoordsInput,
): { x: number; y: number } {
  const { confirmedPlanos, readScaleMap, readOrigenMap, planImages } = input;
  const plan = confirmedPlanos.find((p) => p.nivel !== null && String(p.nivel) === String(nivel));
  const scaleM = (plan?.scale ? plan.scale / 100 : null) || readScaleMap?.[nivel] || 0.5;
  const planData = plan ? planImages?.get(plan.id) : null;
  const scale = 1.5;
  let pageW = 842;
  let pageH = 595;
  if (planData) {
    pageW = planData.w / scale;
    pageH = planData.h / scale;
  } else if (planImages) {
    for (const [, pd] of planImages) {
      pageW = pd.w / scale;
      pageH = pd.h / scale;
      break;
    }
  }
  const ox = plan?.origen?.x_px ?? readOrigenMap?.[nivel]?.x_px ?? pageW / 2;
  const oy = plan?.origen?.y_px ?? readOrigenMap?.[nivel]?.y_px ?? pageH / 2;

  const x_m = (px - ox) * ((2.54 * scaleM) / 96);
  const y_m = (py - oy) * ((2.54 * scaleM) / 96);
  return {
    x: x_m * ISO_SCALE,
    y: y_m * ISO_SCALE,
  };
}

/** Pasa una altura en mm a unidades iso (1 m = 150). El nivel se acepta por compatibilidad con los pintores y no se usa.
 * Ej: getZPix(1000) -> 150. */
export function getZPix(zMm: number, _nivel?: number): number {
  const zMeters = zMm / 1000;
  return zMeters * ISO_SCALE;
}

/** Entradas explícitas del encuadre: datos por red, redes/pisos visibles, mapas de niveles y profundidades, conversores y cámara actual. */
export interface ViewFitInput {
  dataByNet: Record<string, { ramales: IsoRamal[]; bajantes: IsoBajante[] }>;
  activeNets: ReadonlySet<string>;
  profByNet: Record<string, number>;
  nptMap: Record<number, number>;
  pisosVisibles: Set<number> | null;
  confirmedPlanos: PlanItem[];
  coords: IsoCoordsInput;
  rotZ: number;
  rotX: number;
  scaleZ: number;
  zoom: number;
  offX: number;
  offY: number;
  size: { w: number; h: number };
}

/** Cámara que encuadra lo visible: zoom ya limitado a 0.1–10 y desplazamiento en píxeles de pantalla. */
export interface ViewFitResult {
  zoom: number;
  offX: number;
  offY: number;
}

/** Encuadra lo visible (redes activas y pisos visibles, como el pintor: ramales, bajantes y esquinas de lámina) calculando zoom y desplazamiento con 60 px de margen; sin puntos devuelve null y el padre no mueve nada.
 * Ej: proyecto sin trazos visibles -> null y la cámara queda como estaba. */
export function computeFitView(input: ViewFitInput): ViewFitResult | null {
  const {
    dataByNet,
    activeNets,
    profByNet,
    nptMap,
    pisosVisibles,
    confirmedPlanos,
    coords,
    rotZ,
    rotX,
    scaleZ,
    zoom,
    offX,
    offY,
    size: { w: W, h: H },
  } = input;
  if (W < 10 || H < 10) return null;
  const cx = W / 2,
    cy = H / 2;
  const pts: ProjPt[] = [];
  const planImages = coords.planImages;

  for (const [netId, netData] of Object.entries(dataByNet)) {
    if (!activeNets.has(netId)) continue;
    const prof = profByNet[netId] ?? 0;
    for (const r of netData.ramales) {
      // Mismo filtro que el pintor: encuadrar no debe incluir pisos ocultos.
      if (pisosVisibles && !pisosVisibles.has(r.planNivel)) continue;
      // `prof` (Parámetros de Diseño > Materiales por red > "Profundidad de instalación
      // respecto a NPT (nivel de piso topográfico)") se guarda NEGATIVO bajo losa (p. ej. sanitaria -0.70). En esta
      // proyección un z MÁS POSITIVO se renderiza MÁS ABAJO en pantalla (ver project() en
      // geometry.ts: y2 crece con z en el rotX=-45° por defecto), así que la profundidad
      // negativa debe RESTARSE para empujar el trazo hacia abajo — sumarla (comportamiento
      // anterior) lo empujaba hacia arriba.
      const z = (nptMap[r.planNivel] || 0) - prof * 1000;
      const z_pix = getZPix(z, r.planNivel);
      for (const p of r.pts) {
        const iso = getIsoCoords(p[0], p[1], r.planNivel, coords);
        pts.push(project(iso.x, iso.y, z_pix, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy));
      }
    }
    for (const b of netData.bajantes) {
      if (!bajanteVisible(b, pisosVisibles, confirmedPlanos)) continue;
      const prof2 = profByNet[b.net] ?? 0;
      // npt YA viene en mm (lo mismo que nptMap): NO se multiplica por 1000. Con el
      // factor de más, un bajante con npt=2700 quedaba a 2 700 000 (400 km por encima
      // de sus propios ramales) y se dibujaba fuera del lienzo. La profundidad está en
      // m: se convierte a mm restándola (signo NEGATIVO bajo losa, igual que el ramal).
      let baseZ = (b.nptBase || 0) - prof2 * 1000;
      let cimaZ = (b.nptCima || 0) - prof2 * 1000;
      const currentZ = nptMap[b.planNivel] || 0;
      let targetZ = currentZ;
      if (b.descargaEnId) {
        const parts = splitPtr(b.descargaEnId, b.planId);
        const targetPlanId = parts[0];
        const targetId = parts[1];
        const targetRamal = netData.ramales.find(
          (rr) => rr.id === targetId && String(rr.planId) === String(targetPlanId),
        );
        if (targetRamal) {
          targetZ = nptMap[targetRamal.planNivel] || 0;
        } else {
          // "Destino" también puede ser otra bajante en un piso inferior, no solo un ramal.
          const targetBajante = netData.bajantes.find(
            (bb) => bb.id === targetId && String(bb.planId) === String(targetPlanId),
          );
          if (targetBajante) targetZ = nptMap[targetBajante.planNivel] || 0;
        }
      }
      if (baseZ === 0 && cimaZ === 0) {
        if (targetZ < currentZ) {
          cimaZ = currentZ;
          baseZ = targetZ;
        } else if (targetZ > currentZ) {
          baseZ = currentZ;
          cimaZ = targetZ;
        } else {
          baseZ = currentZ;
          cimaZ = currentZ + 1000;
        }
      }
      const baseZ_pix = getZPix(baseZ, b.planNivel);
      const cimaZ_pix = getZPix(cimaZ, b.planNivel);
      const iso = getIsoCoords(b.x, b.y, b.planNivel, coords);
      pts.push(project(iso.x, iso.y, baseZ_pix, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy));
      pts.push(project(iso.x, iso.y, cimaZ_pix, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy));
    }
  }

  if (planImages && planImages.size > 0) {
    for (const [planId, planData] of planImages) {
      const plan = confirmedPlanos.find((p) => p.id === planId);
      if (!plan || plan.nivel == null) continue;
      if (pisosVisibles && !pisosVisibles.has(Number(plan.nivel))) continue;
      const z = nptMap[plan.nivel] || 0;
      const z_pix = getZPix(z, plan.nivel);
      const imgW = planData.w;
      const imgH = planData.h;
      const scale = 1.5;
      const pageW = imgW / scale;
      const pageH = imgH / scale;
      const tl_iso = getIsoCoords(0, 0, plan.nivel, coords);
      const tr_iso = getIsoCoords(pageW, 0, plan.nivel, coords);
      const bl_iso = getIsoCoords(0, pageH, plan.nivel, coords);
      const br_iso = getIsoCoords(pageW, pageH, plan.nivel, coords);
      pts.push(project(tl_iso.x, tl_iso.y, z_pix, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy));
      pts.push(project(tr_iso.x, tr_iso.y, z_pix, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy));
      pts.push(project(bl_iso.x, bl_iso.y, z_pix, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy));
      pts.push(project(br_iso.x, br_iso.y, z_pix, rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy));
    }
  }

  if (pts.length === 0) return null;
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const p of pts) {
    if (p.sx < minX) minX = p.sx;
    if (p.sx > maxX) maxX = p.sx;
    if (p.sy < minY) minY = p.sy;
    if (p.sy > maxY) maxY = p.sy;
  }
  const bw = maxX - minX || 1,
    bh = maxY - minY || 1;
  const pad = 60;
  const newZoom = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh) * zoom;
  const cx_screen = (minX + maxX) / 2;
  const cy_screen = (minY + maxY) / 2;
  const cx_unzoomed = (cx_screen - offX - W / 2) / zoom;
  const cy_unzoomed = (cy_screen - offY - H / 2) / zoom;
  const newOffX = -cx_unzoomed * newZoom;
  const newOffY = -cy_unzoomed * newZoom;
  return {
    zoom: Math.max(0.1, Math.min(10, newZoom)),
    offX: newOffX,
    offY: newOffY,
  };
}
