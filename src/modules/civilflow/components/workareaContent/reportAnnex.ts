/** Anexo de aparatos del Informe: descarga el PDF (formato de documento portátil) fijo, lo recorta y lo guarda
 *  como PDF a medida. Ej: hoja 1701×2551 pt -> el PDF final sale sin la franja del rótulo inferior. */
import { getPdfjs } from '../../utils/lazyPdfjs';

const ANEXO_PDF_URL = '/docs/detalle-instalacion-aparatos-hsg.pdf';
// Altura, en puntos PDF (espacio de página, independiente de la escala de renderizado), del
// rótulo inferior (PROYECTO/CONTIENE/OBSERVACIONES/FECHA/PLANO No) de la hoja de origen. Medida
// directamente sobre ese activo fijo: el bloque del rótulo va de ~174pt sobre el borde inferior
// hasta el borde inferior en una página de 1701×2551pt, con un margen vacío grande encima —
// seguro recortar con una constante en vez de buscarlo por texto (la fuente embebida de este PDF
// tiene el mapa de glifos roto, así que el texto extraído como "PROYECTO" sale corrupto como
// "PRO<ECTO" y no se puede buscar de forma fiable; además, palabras como "ESCALA" se reutilizan
// en otras partes del dibujo).
const ANEXO_ROTULO_HEIGHT_PT = 185;

/** Descarga el anexo de aparatos: baja el PDF fijo (recurso externo, cancelable por AbortSignal), lo rasteriza con
 * lado mayor ≤2200 px (escala ≤2.5) y recorta el rótulo inferior de la hoja (constante de 185 pt: la fuente
 * embebida corrompe el texto extraído, no se puede buscar por palabra) antes de incrustarlo en un PDF a medida en
 * px. Ej: hoja 1701×2551 pt -> el PDF final sale sin la franja del rótulo y sin depender del texto del PDF. */
export async function downloadAnexoPdf(signal?: AbortSignal): Promise<void> {
  const r = await fetch(ANEXO_PDF_URL, { signal });
  if (!r.ok) throw new Error('No se encontró el anexo.');
  const buf = await r.arrayBuffer();
  const pdfjsLib = await getPdfjs();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const page = await pdf.getPage(1);

  const baseVp = page.getViewport({ scale: 1 });
  const targetLongSide = 2200;
  const scale = Math.min(2.5, targetLongSide / Math.max(baseVp.width, baseVp.height));
  const vp = page.getViewport({ scale });

  const cropY = Math.max(1, Math.round(vp.height - ANEXO_ROTULO_HEIGHT_PT * scale));

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = Math.floor(vp.width);
  fullCanvas.height = Math.floor(vp.height);
  await page.render({ canvas: fullCanvas, viewport: vp }).promise;

  const cropH = cropY < fullCanvas.height ? cropY : fullCanvas.height;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = fullCanvas.width;
  outCanvas.height = cropH;
  const ctx = outCanvas.getContext('2d');
  if (ctx) ctx.drawImage(fullCanvas, 0, 0);

  const dataUrl = outCanvas.toDataURL('image/png');
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: outCanvas.width >= outCanvas.height ? 'landscape' : 'portrait',
    unit: 'px',
    format: [outCanvas.width, outCanvas.height],
  });
  doc.addImage(dataUrl, 'PNG', 0, 0, outCanvas.width, outCanvas.height);
  doc.save('Detalle instalacion aparatos.pdf');
}
