import PlanoEngine from '../lib/PlanoEngine/PlanoEngine.ts';
import { invalidarIndiceGeometria } from '../lib/PlanoEngine/renderers/frameIndex.ts';
import { getPdfjs } from './lazyPdfjs';
import { escalaDeLamina } from './planScale.ts';
import { TRAZOS_PREFIX } from '../constants/storage-keys.ts';
import { loadFromStorage } from '../services/storageService.ts';
import type { PlanItem } from '../context/PlansContext.tsx';
import type { Piso } from '../lib/shared/projectTypes.ts';
import { pisoLbl } from '../constants';
import { sanitizeFileName } from './formatUtils.ts';
import { ExportCancelada } from './reportExportShared.ts';

/** Sobremuestreo del raster de exportación: la página se dimensiona a la escala real de la lámina (`escalaDeLamina`, 1 en docs nuevos y `scaleM` en docs legados v<7) pero los píxeles reales se renderizan a este factor dentro del mismo cuadro — detalle real al acercar por encima del 100 % sin mover ningún elemento. */
const RENDER_SCALE = 3;

/** Escala base de la lámina para exportar: coincide con el visor en vivo (`parsePdf.ts`).
 * Ej: doc v>=7 → 1; doc legado v<7 con `scaleM: 0.5` → 0.5. */
export function escalaExportLamina(planId: string | number | null | undefined): number {
  return escalaDeLamina(planId) ?? 1;
}

/** Tamaño LÓGICO de la página PDF de salida: el nativo de la lámina (escala 1), sin el factor
 *  de la escala de captura del visor. Sin esto, un doc legado (escala 2) salía al doble de
 *  tamaño físico que uno nuevo (escala 1) en el mismo PDF — páginas mezcladas grandes/chicas.
 *  Ej: viewport 2268×3401 a escala 2 → página 1134×1701, igual que su gemelo en escala 1. */
export function tamanoPaginaExport(
  w: number,
  h: number,
  laminaScale: number,
): { w: number; h: number } {
  const s = laminaScale > 0 ? laminaScale : 1;
  return { w: Math.round(w / s), h: Math.round(h / s) };
}

/** Elimina del motor de exportación TODO elemento de las redes excluidas, a nivel de datos:
 *  ramales, bajantes, áreas y fantasmas entrepisos. El trazo que no existe ningún renderer lo
 *  puede pintar. Exportado puro para test directo. */
export function filtraRedesParaExport(
  eng: {
    ramales: Array<{ net: string }>;
    bajantes: Array<{ net: string }>;
    areas: Array<{ net?: string }>;
    crossFloorGhosts: Array<{ net: string }>;
    _hiddenNets: Set<string>;
  },
  ocultarNets?: Set<string>,
): void {
  if (!ocultarNets || ocultarNets.size === 0) return;
  eng.ramales = eng.ramales.filter((r) => !ocultarNets.has(r.net));
  eng.bajantes = eng.bajantes.filter((b) => !ocultarNets.has(b.net));
  eng.crossFloorGhosts = eng.crossFloorGhosts.filter((g) => !ocultarNets.has(g.net));
  eng.areas = eng.areas.filter((a) => !a.net || !ocultarNets.has(a.net));
  eng._hiddenNets = new Set(ocultarNets);
}

/** Compone un piso para exportar sin abrir el visor: rasteriza la página PDF a RENDER_SCALE× y dibuja encima los trazos persistidos con un PlanoEngine desacoplado (fuera de pantalla, con nivelActual fijado o todo sería fantasma); el finally destruye motor Y tarea pdf.js (sin destroy quedan 10 workers retenidos en 10 pisos).
 * Ej: devuelve {dataUrl PNG, w, h lógicos a escala 1} para colocar en el PDF al tamaño físico original. Con ocultarNets el filtro es a nivel de datos y se invalida el índice 2D. */
async function renderPlanoComposite(
  plan: PlanItem,
  pisos: Piso[],
  ocultarNets?: Set<string>,
): Promise<{ dataUrl: string; w: number; h: number } | null> {
  const pdfjsLib = await getPdfjs();
  const buf = await plan.file.arrayBuffer();
  // El destroy() de pdfjs 6 vive en el LOADING TASK (libera documento + worker), no en el proxy.
  const task = pdfjsLib.getDocument({ data: buf });
  const pdf = await task.promise;
  let eng: PlanoEngine | null = null;
  try {
    const page = await pdf.getPage(1);
    const laminaScale = escalaExportLamina(plan.id);
    const viewport = page.getViewport({ scale: laminaScale });
    const w = viewport.width;
    const h = viewport.height;
    const scaledViewport = page.getViewport({ scale: laminaScale * RENDER_SCALE });
    const sw = Math.floor(scaledViewport.width);
    const sh = Math.floor(scaledViewport.height);

    const pdfCanvas = document.createElement('canvas');
    pdfCanvas.width = sw;
    pdfCanvas.height = sh;
    await page.render({ canvas: pdfCanvas, viewport: scaledViewport }).promise;

    const drawCanvas = document.createElement('canvas');
    drawCanvas.width = sw;
    drawCanvas.height = sh;

    const detachedCw = document.createElement('div');
    eng = new PlanoEngine(detachedCw, null, drawCanvas);
    // Mismo factor exacto en X/Y que pdf.js (`RENDER_SCALE`): antes se calculaba `sw / Math.floor(w)`,
    // que distorsionaba la relación de aspecto en hojas con tamaño decimal (ISO A0–A4).
    eng.dpr = RENDER_SCALE;
    eng.setPageSize(w, h);
    eng.resizeCanvas(w, h);
    if (drawCanvas.width !== sw || drawCanvas.height !== sh) {
      drawCanvas.width = sw;
      drawCanvas.height = sh;
      eng.ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
    }

    // Igual que el visor en vivo (`PdfViewerEngineInit.ts`): permite que `splitPtr` resuelva
    // vínculos del mismo piso al pintar conexiones de bajantes/cajas durante la exportación.
    eng._loadedPlanId = plan.id;

    // nivelActual default a null en un engine fresco — renderBajantes.ts (bajantes, montantes,
    // contadores, calentadores) compara el piso propio de cada elemento contra él para decidir si
    // es un "fantasma" de otro piso, así que dejarlo sin fijar hacía que cada uno de esos
    // elementos se renderizara como un fantasma/placeholder adyacente a fantasma en vez de su
    // símbolo real. Fijarlo igual que syncEngine de PdfViewer.tsx hace para el visor en vivo.
    const floorObj = pisos.find((p) => String(p.n) === String(plan.nivel));
    eng.nivelActual = floorObj
      ? { ...floorObj, label: pisoLbl(floorObj.n), npt: Number(floorObj.npt) }
      : null;
    eng.nptLevels = pisos.map((p) => ({ label: pisoLbl(p.n), npt: Number(p.npt) }));
    eng.zoom = 1;
    eng.offX = 0;
    eng.offY = 0;

    const raw = loadFromStorage<unknown>(TRAZOS_PREFIX + plan.id, null);
    if (raw) eng.loadWork(typeof raw === 'string' ? raw : JSON.stringify(raw));
    // Igual que `useStrokesLoader.ts`: si el doc no trae definedScaleM, usa la escala definida
    // del plano para que etiquetas y símbolos escalen igual que en el visor.
    if (
      eng.definedScaleM <= 0 &&
      typeof plan.definedScale === 'number' &&
      Number.isFinite(plan.definedScale) &&
      plan.definedScale > 0
    ) {
      eng.setDefinedScaleM(plan.definedScale);
    }
    // Selección de redes del usuario (informes → "Redes a descargar"): filtro a nivel de
    // DATOS (el trazo que no existe ningún renderer lo puede pintar) — el chequeo repartido
    // en _hiddenNets dejaba pasar capas (el PDF imprimía todas las redes igual). La línea
    // _hiddenNets queda como defensa extra para las capas que ya la respetan.
    const piezasAntesDelFiltro = eng.ramales.length + eng.bajantes.length;
    filtraRedesParaExport(eng, ocultarNets);
    // El filtro sacó ramales/bajantes del motor: el índice 2D (construido por el render de
    // loadWork con el doc completo) serviría conexiones de redes que este PDF no lleva.
    if (eng.ramales.length + eng.bajantes.length !== piezasAntesDelFiltro) {
      invalidarIndiceGeometria(eng);
    }
    if (import.meta.env.DEV) {
      // Trazas de diagnóstico del filtro (caso "el PDF imprime todas las redes"): el set
      // recibido + lo que quedó vivo en el motor de export por red.
      const porRed: Record<string, number> = {};
      for (const r of eng.ramales) porRed[r.net] = (porRed[r.net] || 0) + 1;
      // eslint-disable-next-line no-console -- diagnóstico del export (solo DEV)
      console.log(
        `[CF-EXPORT] "${plan.name}" ocultar=[${[...(ocultarNets ?? [])].join(',')}] ramalesPorRed=`,
        porRed,
      );
    }
    eng.zoom = 1;
    eng.offX = 0;
    eng.offY = 0;
    eng.render();

    const out = document.createElement('canvas');
    out.width = sw;
    out.height = sh;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, sw, sh);
    ctx.drawImage(pdfCanvas, 0, 0);
    ctx.drawImage(drawCanvas, 0, 0);
    // Colocado en el PDF al tamaño NATIVO de la lámina (w/laminaScale): mismo tamaño físico
    // de página en todos los pisos, sin importar la escala de captura de cada documento.
    return { dataUrl: out.toDataURL('image/png'), ...tamanoPaginaExport(w, h, laminaScale) };
  } finally {
    eng?.destroy();
    await task.destroy();
  }
}

/** Descarga TODOS los planos confirmados en un solo PDF (del nivel mayor al menor), cada página a su tamaño lógico en px (unit:'px', format:[w,h] por plano) con la imagen compuesta a RENDER_SCALE×; cancelación entre láminas vía shouldCancel + yield, así el clic se procesa antes del siguiente raster.
 * Ej: proyecto sin planos confirmados -> lanza Error en vez de guardar un PDF vacío. */
export async function downloadPlanosPdf(
  plans: PlanItem[],
  pisos: Piso[],
  ocultarNets?: Set<string>,
  shouldCancel?: () => boolean,
): Promise<void> {
  const confirmed = plans
    .filter((p) => p.status === 'confirmed')
    .toSorted((a, b) => (b.nivel ?? 0) - (a.nivel ?? 0));
  if (confirmed.length === 0) throw new Error('No hay planos confirmados para descargar.');

  const { jsPDF } = await import('jspdf');
  let doc: InstanceType<typeof jsPDF> | null = null;

  for (const plan of confirmed) {
    // Punto de cancelación (botón Cancelar, orig. usuario): entre láminas. El yield deja
    // procesar el click antes del raster (la lámina en curso termina, el resto no empieza).
    if (shouldCancel?.()) throw new ExportCancelada();
    await new Promise((r) => setTimeout(r, 0));
    const composite = await renderPlanoComposite(plan, pisos, ocultarNets);
    if (!composite) continue;
    const { dataUrl, w, h } = composite;
    const orientation = w >= h ? 'landscape' : 'portrait';
    if (!doc) {
      doc = new jsPDF({ orientation, unit: 'px', format: [w, h] });
    } else {
      doc.addPage([w, h], orientation);
    }
    doc.addImage(dataUrl, 'PNG', 0, 0, w, h);
  }

  if (!doc) throw new Error('No se pudo generar ningún plano.');
  doc.save(`${sanitizeFileName('Planos de red')}.pdf`);
}
