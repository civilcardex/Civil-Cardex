// Harness de rendimiento del VISOR PDF en el NAVEGADOR (variante harness, ver
// tests/viewer.spec.ts): reproduce la operación del PdfViewer con pdfjs-dist — carga
// de lámina, primer render a canvas (primer paint) y zoom/pan sintético sobre el
// raster cacheado (drawImage con transform), que es lo que el visor hace por frame.
// No monta el componente React PdfViewer: la ruta real /flow/:id/dibujo exige
// auth + proyecto (RequireModule + CivilFlowProviders) y no es accesible sin login.
// Sin app, sin Supabase, sin red. Lo consume tests/viewer.spec.ts vía window.__viewerHarness.
import { jsPDF } from 'jspdf';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ViewerPerfResultado {
  navegador: string;
  bytes: number;
  paginas: number;
  /** getDocument hasta listo (ms), tras calentamiento del worker. */
  cargaMs: number;
  /** Primer render de la lámina a canvas 2D a escala 1.5 = primer paint (ms). */
  primerPaintMs: number;
  /** Zoom/pan sintético (rAF, 3 s): frames, segundos, FPS. */
  zoomPan: { frames: number; segundos: number; fps: number };
  /** Huella FNV-1a de los píxeles del primer paint (correctitud: no en blanco). */
  checksum: number;
  /** performance.memory es informativa (solo Chromium, ruido de GC). */
  memoriaUsadaMiB?: number;
}

interface MemoriaChromium {
  usedJSHeapSize: number;
}

declare global {
  interface Window {
    __viewerHarness: {
      run: (opciones?: { segundosZoomPan?: number }) => Promise<ViewerPerfResultado>;
    };
  }
}

const LINEAS_POR_PAGINA = 60;
const PAGINAS = 10;

/** PDF sintético pequeño determinista (10 páginas de texto, ~70 KB). */
function generarPdf(paginas: number): Uint8Array {
  const doc = new jsPDF({ format: 'a4' });
  const lineas = Array.from(
    { length: LINEAS_POR_PAGINA },
    (_, i) =>
      `Lamina sintetico ${String(i).padStart(3, '0')}  tramo=AF-${i}  caudal=${(1 + (i % 7) * 0.321).toFixed(3)} L/s`,
  );
  doc.setFontSize(8);
  for (let p = 0; p < paginas; p++) {
    if (p > 0) doc.addPage();
    doc.text(lineas, 8, 10);
  }
  return new Uint8Array(doc.output('arraybuffer'));
}

/** Calentamiento descartable: el primer getDocument paga el arranque del worker. */
async function calentar(): Promise<void> {
  const bytes = generarPdf(1);
  const tarea = pdfjsLib.getDocument({ data: bytes.slice() });
  const doc = await tarea.promise;
  await doc.getPage(1);
  await tarea.destroy();
}

function huellaPixeles(ctx: CanvasRenderingContext2D, ancho: number, alto: number): number {
  const datos = ctx.getImageData(0, 0, ancho, alto).data;
  let h = 0x811c9dc5;
  for (let i = 0; i < datos.length; i += 16) {
    h ^= datos[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function memoriaUsadaMiB(): number | undefined {
  const memoria = (performance as Performance & { memory?: MemoriaChromium }).memory;
  return memoria ? Math.round((memoria.usedJSHeapSize / 2 ** 20) * 10) / 10 : undefined;
}

export async function run(opciones?: { segundosZoomPan?: number }): Promise<ViewerPerfResultado> {
  const estado = document.getElementById('estado');
  const segundosZoomPan = opciones?.segundosZoomPan ?? 3;
  await calentar();

  const bytes = generarPdf(PAGINAS);
  const t0 = performance.now();
  const tarea = pdfjsLib.getDocument({ data: bytes.slice() });
  const doc = await tarea.promise;
  const cargaMs = performance.now() - t0;

  const pagina = await doc.getPage(1);
  const viewport = pagina.getViewport({ scale: 1.5 });
  const canvas = document.getElementById('lamina') as HTMLCanvasElement;
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2D no disponible');

  // Primer paint: render completo de la lámina a canvas (operación del visor real).
  const t1 = performance.now();
  await pagina.render({ canvas, viewport }).promise;
  const primerPaintMs = performance.now() - t1;
  const checksum = huellaPixeles(ctx, canvas.width, canvas.height);

  // Raster cacheado fuera de pantalla: el visor no re-renderiza el PDF por frame,
  // solo lo mueve/escala. El zoom/pan sintético dibuja ese bitmap con offsets.
  const cache = document.createElement('canvas');
  cache.width = canvas.width;
  cache.height = canvas.height;
  cache.getContext('2d')?.drawImage(canvas, 0, 0);

  const inicio = performance.now();
  let frames = 0;
  await new Promise<void>((resolve) => {
    const frame = (): void => {
      frames++;
      const t = (performance.now() - inicio) / 1000;
      // Pan cíclico + zoom oscilante 1.0→2.0→1.0 (pasos del visor real).
      const zoom = 1 + (Math.sin(t * 1.5) + 1) / 2;
      const offX = Math.sin(t) * 120;
      const offY = Math.cos(t) * 80;
      ctx.fillStyle = '#0b1220';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(cache, offX, offY, canvas.width * zoom, canvas.height * zoom);
      if (performance.now() - inicio < segundosZoomPan * 1000) requestAnimationFrame(frame);
      else resolve();
    };
    requestAnimationFrame(frame);
  });
  const segundos = (performance.now() - inicio) / 1000;
  await tarea.destroy();

  const resultado: ViewerPerfResultado = {
    navegador: navigator.userAgent,
    bytes: bytes.byteLength,
    paginas: PAGINAS,
    cargaMs: Math.round(cargaMs * 10) / 10,
    primerPaintMs: Math.round(primerPaintMs * 10) / 10,
    zoomPan: {
      frames,
      segundos: Math.round(segundos * 100) / 100,
      fps: Math.round((frames / segundos) * 10) / 10,
    },
    checksum,
    memoriaUsadaMiB: memoriaUsadaMiB(),
  };
  if (estado)
    estado.textContent = `Listo: primer paint ${resultado.primerPaintMs} ms · zoom/pan ${resultado.zoomPan.fps} fps.`;
  return resultado;
}

window.__viewerHarness = { run };
