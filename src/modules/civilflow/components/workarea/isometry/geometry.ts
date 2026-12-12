import { leerDocDePlan } from '../../../utils/readPlanDrawing';
import { loadPDF } from '../../../services/idbStorage.ts';
import { getPdfjs } from '../../../utils/lazyPdfjs';
import type { PlanoRamal, PlanoBajante } from '../../../lib/PlanoEngine/PlanoState.ts';
import type { CrossFloorGhost } from '../../../utils/associateBajanteAcrossFloors';
import type { PlanItem } from '../../../context/PlansContext.tsx';

interface ProjPt {
  sx: number;
  sy: number;
}

export type IsoRamal = PlanoRamal & { planNivel: number; planId: string };
export type IsoBajante = PlanoBajante & {
  planNivel: number;
  planId: string;
  _isCrossFloorGhost?: boolean;
  targetBajanteId?: string;
};

/** Unidades iso por metro mundial — el espacio de proyección es uniforme a esta escala (getIsoCoords y getZPix multiplican los metros por este
 * valor), de modo que una dimensión de 1 m abarca ISO_SCALE unidades iso. */
export const ISO_SCALE = 150;

/** Proyecta un punto iso (unidades con 1 m = 150) a px de pantalla: rota rotZ/rotX en grados, aplica scaleZ solo a Z, luego zoom+desplazamiento+centro.
 * Ej: project(150, 0, 0, 0, 0, 1, 1, 0, 0, 400, 300) -> {sx: 550, sy: 300}. Con rotX=-45 un Z mayor baja en pantalla (signo que usan prof/npt). */
function project(
  x: number,
  y: number,
  z: number,
  rotZDeg: number,
  rotXDeg: number,
  scaleZ: number,
  zoom: number,
  offX: number,
  offY: number,
  cx: number,
  cy: number,
): ProjPt {
  const rZ = (rotZDeg * Math.PI) / 180;
  const rX = (rotXDeg * Math.PI) / 180;
  const x1 = x * Math.cos(rZ) - y * Math.sin(rZ);
  const y1 = x * Math.sin(rZ) + y * Math.cos(rZ);
  const y2 = y1 * Math.cos(rX) - z * scaleZ * Math.sin(rX);
  return { sx: x1 * zoom + offX + cx, sy: y2 * zoom + offY + cy };
}

interface StoredDrawing {
  scaleM?: number;
  origen?: { x_px: number; y_px: number };
  ramales?: PlanoRamal[];
  bajantes?: PlanoBajante[];
  crossFloorGhosts?: CrossFloorGhost[];
}

/** Lee la caché local de dibujo de cada piso y agrupa ramales/tributarios y bajantes por red pedida, con escala y origen por nivel; los fantasmas entre pisos (XFG (fantasma entrepisos)) entran en segunda pasada como bajantes sintéticas _isCrossFloorGhost que no suman totales.
 * Ej: piso sin caché en esta sesión no aporta nada hasta que el prefetch la llena (datos tardíos: ver IsometryGeneral). */
function readDrawingAll(plans: PlanItem[], netIds: string[]) {
  const dataByNet: Record<string, { ramales: IsoRamal[]; bajantes: IsoBajante[] }> = {};
  for (const nid of netIds) dataByNet[nid] = { ramales: [], bajantes: [] };
  const scaleMap: Record<number, number> = {};
  const origenMap: Record<number, { x_px: number; y_px: number }> = {};
  // Los ghosts se recogen por separado y se convierten en entradas sintéticas de bajante
  // dibujables (pero con la línea de conector suprimida — ver el flag `_isCrossFloorGhost` y
  // useIsometryRender.ts) más abajo. La posición del ghost es el ancla visual realmente buscada
  // para la conexión entre pisos — posiblemente desfasada a propósito del destino real mediante
  // una desviación Ldesvio — por lo que el conector de la bajante origen real debe llegar
  // exactamente a ESTE punto, no a otra bajante/ramal encontrado resolviendo descargaEnId por su
  // cuenta. El ghost nunca dibuja su propia copia de esa misma línea (sería la misma conexión
  // renderizada dos veces, una desde cada extremo).
  const ghostsByNet: Record<
    string,
    Array<CrossFloorGhost & { planNivel: number; planId: string }>
  > = {};
  for (const nid of netIds) ghostsByNet[nid] = [];
  for (const plan of plans) {
    if (plan.nivel == null) continue;
    const data = leerDocDePlan<StoredDrawing>(plan.id);
    if (!data) continue;
    if (data.scaleM) scaleMap[plan.nivel] = data.scaleM;
    if (data.origen) origenMap[plan.nivel] = data.origen;
    for (const netId of netIds) {
      for (const r of data.ramales || []) {
        // Ramales Y tributarios (orig. usuario: todos los elementos del plano en iso); los
        // Ldesvio (LD_) ya entran porque son tipo 'ramal'.
        if (r.net === netId && (r.tipo === 'ramal' || r.tipo === 'tributario'))
          dataByNet[netId].ramales.push({ ...r, planNivel: plan.nivel, planId: String(plan.id) });
      }
      for (const b of data.bajantes || []) {
        if (b.net === netId)
          dataByNet[netId].bajantes.push({ ...b, planNivel: plan.nivel, planId: String(plan.id) });
      }
      // Ghosts entre pisos: se reservan hasta la segunda pasada de más abajo (ver comentario de
      // ghostsByNet).
      for (const g of data.crossFloorGhosts || []) {
        if (g.net !== netId) continue;
        ghostsByNet[netId].push({ ...g, planNivel: plan.nivel, planId: String(plan.id) });
      }
    }
  }

  for (const netId of netIds) {
    for (const g of ghostsByNet[netId]) {
      dataByNet[netId].bajantes.push({
        id: g.id,
        net: g.net,
        tipo: 'bajante',
        code: g.code,
        x: g.x,
        y: g.y,
        pisoBase: '',
        pisoCima: '',
        nptBase: 0,
        nptCima: 0,
        hVert: 0,
        dNominal: g.dNominal,
        recibeDeIds: [],
        alimentaIds: [],
        descargaEnId: `${g.sourcePlanId}|${g.sourceBajanteId}`,
        // Carga heredada del enlace (la misma que muestran el montante de destino y el
        // Ldesvio): el fantasma la muestra, pero NO cuenta para ningún total de la isometría.
        ucAcum: g.ucAcum ?? 0,
        ucExtra: 0,
        area_m2: 0,
        desplazamientos: {},
        lblOffX: 0,
        lblOffY: 0,
        labelAngle: 0,
        labelX: 0,
        labelY: 0,
        direccion: g.direccion,
        planNivel: g.planNivel,
        planId: g.planId,
        _isCrossFloorGhost: true,
        targetBajanteId: g.targetBajanteId,
      });
    }
  }

  return { dataByNet, scaleMap, origenMap };
}

/** Rasteriza la primera página del PDF del plano a escala 1.5 (recurso externo: IndexedDB + pdf.js) y devuelve canvas y viewport en px; null si el archivo no existe o la carga/render falla (el fondo simplemente no se dibuja).
 * Ej: plano confirmado sin PDF guardado -> null y la isometría sigue solo con redes. */
async function loadPlanImage(
  plan: PlanItem,
): Promise<{ nivel: number; img: HTMLCanvasElement; w: number; h: number } | null> {
  try {
    const file = await loadPDF(plan.id);
    if (!file) return null;
    const buf = await file.arrayBuffer();
    const pdfjsLib = await getPdfjs();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    const page = await pdf.getPage(1);
    const vp = page.getViewport({ scale: 1.5 });
    const c = document.createElement('canvas');
    c.width = Math.floor(vp.width);
    c.height = Math.floor(vp.height);
    await page.render({ canvas: c, viewport: vp }).promise;
    return { nivel: plan.nivel as number, img: c, w: vp.width, h: vp.height };
  } catch {
    return null;
  }
}

export { project, readDrawingAll, loadPlanImage };
export type { ProjPt };
