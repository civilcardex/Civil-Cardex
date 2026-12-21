// Harness de rendimiento de PDF en el NAVEGADOR: genera PDFs sintéticos deterministas
// con jspdf y los mide con pdfjs-dist (getDocument + render de la primera página en
// canvas 2D a varias escalas). Sin app, sin Supabase, sin red.
// Lo consume performance/browser/tests/pdf.spec.ts a través de window.__pdfHarness.
import { jsPDF } from 'jspdf';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfEscalaResultado {
  escala: number;
  /** getDocument hasta documento listo (ms). */
  cargaMs: number;
  /** getPage(1) (ms). */
  paginaMs: number;
  /** render de la primera página en canvas 2D (ms). */
  renderMs: number;
  anchoPx: number;
  altoPx: number;
  /** Huella FNV-1a muestreada de los píxeles del canvas (correctitud del render). */
  checksum: number;
  /** performance.memory es informativa (solo Chromium, ruido de GC). */
  memoriaUsadaMiB?: number;
}

export interface PdfCasoResultado {
  caso: 'ligero' | 'medio' | 'grande';
  bytes: number;
  paginas: number;
  escalas: PdfEscalaResultado[];
}

export interface PdfPerfResultado {
  navegador: string;
  casos: PdfCasoResultado[];
}

/** Escala GRANDE (30 MB) del visor: un PDF sintético, carga + render de la página 1. */
export interface PdfEscalaGrandeResultado {
  navegador: string;
  paginas: number;
  bytes: number;
  /** Generación del PDF con jspdf (no es la medición del visor; contexto). */
  generacionMs: number;
  cargaMs: number;
  paginaMs: number;
  renderMs: number;
  checksum: number;
  memoriaAntesMiB?: number;
  memoriaDespuesMiB?: number;
}

/** Un ciclo abrir/cerrar: getDocument -> getPage(1) -> render -> destroy (libera worker). */
export interface PdfCicloResultado {
  ciclo: number;
  cargaMs: number;
  paginaMs: number;
  renderMs: number;
  checksum: number;
  memoriaAntesMiB?: number;
  memoriaTrasDestroyMiB?: number;
}

export interface PdfCiclosResultado {
  navegador: string;
  paginas: number;
  bytes: number;
  ciclos: PdfCicloResultado[];
  /** performance.memory (informativa): el heap no se devuelve al SO, lo reusa el GC. */
  memoriaAntesMiB?: number;
  memoriaFinalMiB?: number;
  memoriaDeltaMiB?: number | null;
  /** true si el ciclo forzó GC (Chromium lanzado con --js-flags=--expose-gc). */
  gcForzado: boolean;
}

interface MemoriaChromium {
  usedJSHeapSize: number;
}

declare global {
  interface Window {
    __pdfHarness: {
      run: (opciones?: { escalas?: number[] }) => Promise<PdfPerfResultado>;
      runEscala: (paginas: number) => Promise<PdfEscalaGrandeResultado>;
      runCiclos: (paginas: number, ciclos?: number) => Promise<PdfCiclosResultado>;
      gc?: () => void;
    };
  }
}

/** Tamaños objetivo en bytes (1-2 MB, ~5 MB, ~15 MB) y páginas calibradas ~7.1 KB/página. */
const CASOS: Array<{ caso: PdfCasoResultado['caso']; objetivoBytes: number; paginas: number }> = [
  { caso: 'ligero', objetivoBytes: 1_500_000, paginas: 210 },
  { caso: 'medio', objetivoBytes: 5_000_000, paginas: 700 },
  { caso: 'grande', objetivoBytes: 15_000_000, paginas: 2100 },
];

const LINEAS_POR_PAGINA = 80;

const redondear = (x: number, decimales: number): number => {
  const f = 10 ** decimales;
  return Math.round(x * f) / f;
};

/** jspdf estampa la fecha en los metadatos: se congela Date SOLO durante la generación. */
function conFechaFija<T>(fn: () => T): T {
  const RealDate = Date;
  const fecha = new RealDate('2026-01-01T00:00:00Z');
  globalThis.Date = class extends RealDate {
    constructor(...args: ConstructorParameters<DateConstructor>) {
      super(...(args.length ? args : [fecha]));
    }
    static now(): number {
      return fecha.getTime();
    }
  } as DateConstructor;
  try {
    return fn();
  } finally {
    globalThis.Date = RealDate;
  }
}

/** PDF sintético determinista de `paginas` páginas de texto (sin imágenes ni fuentes externas). */
function generarPdf(paginas: number): Uint8Array {
  return conFechaFija(() => {
    const doc = new jsPDF({ format: 'a4' });
    const lineas = Array.from(
      { length: LINEAS_POR_PAGINA },
      (_, i) =>
        `Tramo sintetico AF-${String(i).padStart(3, '0')}  caudal=${redondear(1 + (i % 7) * 0.321, 3)} L/s  diametro=${20 + (i % 9) * 5} mm  pendiente=${redondear(0.005 + (i % 5) * 0.005, 3)}`,
    );
    doc.setFontSize(8);
    for (let p = 0; p < paginas; p++) {
      if (p > 0) doc.addPage();
      doc.text(lineas, 8, 10);
    }
    return new Uint8Array(doc.output('arraybuffer'));
  });
}

/** Huella FNV-1a sobre 1 de cada 16 bytes RGBA: barata, determinista y suficiente para detectar un render en blanco. */
function huellaPixeles(ctx: CanvasRenderingContext2D, ancho: number, alto: number): number {
  const datos = ctx.getImageData(0, 0, ancho, alto).data;
  let h = 0x811c9dc5;
  for (let i = 0; i < datos.length; i += 16) {
    h ^= datos[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** Repeticiones del render por página/escala: el primer render paga compilación y
 *  calentamiento del canvas, así que una sola medición es ruido (falso rojo de no-regresión). */
const RENDER_REPS = 3;

type PdfPagina = Awaited<
  ReturnType<Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']>['getPage']>
>;
type PdfViewport = ReturnType<PdfPagina['getViewport']>;

/** Renderiza la página `reps` veces y devuelve la MEDIANA del tiempo en ms.
 *  Ej: renders de 30/25/26 ms → 26 ms. */
async function renderMediana(
  pagina: PdfPagina,
  canvas: HTMLCanvasElement,
  viewport: PdfViewport,
  reps = RENDER_REPS,
): Promise<number> {
  const tiempos: number[] = [];
  for (let i = 0; i < reps; i++) {
    const t0 = performance.now();
    await pagina.render({ canvas, viewport }).promise;
    tiempos.push(performance.now() - t0);
  }
  tiempos.sort((a, b) => a - b);
  const medio = Math.floor(tiempos.length / 2);
  return tiempos.length % 2 ? tiempos[medio] : (tiempos[medio - 1] + tiempos[medio]) / 2;
}

function memoriaUsadaMiB(): number | undefined {
  const memoria = (performance as Performance & { memory?: MemoriaChromium }).memory;
  return memoria ? redondear(memoria.usedJSHeapSize / 2 ** 20, 1) : undefined;
}

async function medirCaso(
  caso: PdfCasoResultado['caso'],
  paginas: number,
  escalas: number[],
): Promise<PdfCasoResultado> {
  const bytes = generarPdf(paginas);
  const resultados: PdfEscalaResultado[] = [];
  for (const escala of escalas) {
    const t0 = performance.now();
    // pdf.js transfiere el buffer al worker: cada medición recibe su propia copia.
    const tarea = pdfjsLib.getDocument({ data: bytes.slice() });
    const doc = await tarea.promise;
    const cargaMs = performance.now() - t0;

    const t1 = performance.now();
    const pagina = await doc.getPage(1);
    const paginaMs = performance.now() - t1;

    const viewport = pagina.getViewport({ scale: escala });
    const canvas = document.getElementById('pagina') as HTMLCanvasElement;
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas 2D no disponible');

    const renderMs = await renderMediana(pagina, canvas, viewport);

    resultados.push({
      escala,
      cargaMs: redondear(cargaMs, 1),
      paginaMs: redondear(paginaMs, 1),
      renderMs: redondear(renderMs, 1),
      anchoPx: canvas.width,
      altoPx: canvas.height,
      checksum: huellaPixeles(ctx, canvas.width, canvas.height),
      memoriaUsadaMiB: memoriaUsadaMiB(),
    });
    // En pdfjs 6 el destroy vive en la loading task (libera el worker), no en el documento.
    await tarea.destroy();
  }
  return { caso, bytes: bytes.byteLength, paginas, escalas: resultados };
}

export async function run(opciones?: { escalas?: number[] }): Promise<PdfPerfResultado> {
  const estado = document.getElementById('estado');
  const escalas = opciones?.escalas ?? [1.5, 3];
  // Calentamiento: el primer getDocument paga el arranque del worker de pdf.js (y la
  // transformación de Vite en dev) ~1 vez; sin esto el costo caería en el caso "ligero".
  await medirCaso('ligero', 2, [1]);
  const casos: PdfCasoResultado[] = [];
  for (const { caso, paginas } of CASOS) {
    if (estado) estado.textContent = `Midiendo PDF ${caso} (${paginas} páginas)…`;
    casos.push(await medirCaso(caso, paginas, escalas));
  }
  if (estado) estado.textContent = 'Listo.';
  return { navegador: navigator.userAgent, casos };
}

/** Abre un PDF ya generado, renderiza la página 1 a escala 1.5 y cierra (destroy del worker). */
async function medirDocumento(
  bytes: Uint8Array,
  escala = 1.5,
): Promise<{
  cargaMs: number;
  paginaMs: number;
  renderMs: number;
  checksum: number;
}> {
  const t0 = performance.now();
  // pdf.js transfiere el buffer al worker: cada apertura recibe su propia copia.
  const tarea = pdfjsLib.getDocument({ data: bytes.slice() });
  const doc = await tarea.promise;
  const cargaMs = performance.now() - t0;

  const t1 = performance.now();
  const pagina = await doc.getPage(1);
  const paginaMs = performance.now() - t1;

  const viewport = pagina.getViewport({ scale: escala });
  const canvas = document.getElementById('pagina') as HTMLCanvasElement;
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2D no disponible');

  const renderMs = await renderMediana(pagina, canvas, viewport);
  const checksum = huellaPixeles(ctx, canvas.width, canvas.height);
  // destroy vive en la loading task: termina el worker y libera el buffer transferido.
  await tarea.destroy();
  return { cargaMs, paginaMs, renderMs, checksum };
}

/** Escala grande (30 MB): genera el PDF, calienta el worker y mide una apertura + render. */
export async function runEscala(paginas: number): Promise<PdfEscalaGrandeResultado> {
  const estado = document.getElementById('estado');
  if (estado) estado.textContent = `Generando PDF de ${paginas} páginas…`;
  const t0 = performance.now();
  const bytes = generarPdf(paginas);
  const generacionMs = performance.now() - t0;
  await medirCaso('ligero', 2, [1]); // calentamiento descartable del worker
  if (estado)
    estado.textContent = `Midiendo PDF grande (${(bytes.byteLength / 2 ** 20).toFixed(1)} MiB)…`;
  const memoriaAntesMiB = memoriaUsadaMiB();
  const medida = await medirDocumento(bytes);
  const memoriaDespuesMiB = memoriaUsadaMiB();
  if (estado) estado.textContent = 'Listo.';
  return {
    navegador: navigator.userAgent,
    paginas,
    bytes: bytes.byteLength,
    generacionMs: redondear(generacionMs, 1),
    cargaMs: redondear(medida.cargaMs, 1),
    paginaMs: redondear(medida.paginaMs, 1),
    renderMs: redondear(medida.renderMs, 1),
    checksum: medida.checksum,
    memoriaAntesMiB,
    memoriaDespuesMiB,
  };
}

/** 5 ciclos abrir/cerrar del MISMO PDF (mismo buffer, copia por apertura): mide cada
 *  ciclo y la memoria antes/después de destroy. Con --js-flags=--expose-gc se fuerza
 *  GC tras cerrar para que la liberación sea observable; sin él el heap medido es
 *  informativo (el GC es perezoso y el heap no se devuelve al SO). */
export async function runCiclos(paginas: number, ciclos = 5): Promise<PdfCiclosResultado> {
  const bytes = generarPdf(paginas);
  await medirCaso('ligero', 2, [1]); // calentamiento descartable del worker
  const gc = window.gc;
  const memoriaAntesMiB = memoriaUsadaMiB();
  const salida: PdfCicloResultado[] = [];
  let checksumPrimero: number | undefined;
  for (let i = 0; i < ciclos; i++) {
    const antes = memoriaUsadaMiB();
    const medida = await medirDocumento(bytes);
    if (i === 0) checksumPrimero = medida.checksum;
    else if (medida.checksum !== checksumPrimero) {
      throw new Error(`ciclo ${i + 1}: render distinto (${checksumPrimero} -> ${medida.checksum})`);
    }
    gc?.();
    const tras = memoriaUsadaMiB();
    salida.push({
      ciclo: i + 1,
      cargaMs: redondear(medida.cargaMs, 1),
      paginaMs: redondear(medida.paginaMs, 1),
      renderMs: redondear(medida.renderMs, 1),
      checksum: medida.checksum,
      memoriaAntesMiB: antes,
      memoriaTrasDestroyMiB: tras,
    });
  }
  const memoriaFinalMiB = memoriaUsadaMiB();
  return {
    navegador: navigator.userAgent,
    paginas,
    bytes: bytes.byteLength,
    ciclos: salida,
    memoriaAntesMiB,
    memoriaFinalMiB,
    memoriaDeltaMiB:
      memoriaAntesMiB !== undefined && memoriaFinalMiB !== undefined
        ? redondear(memoriaFinalMiB - memoriaAntesMiB, 1)
        : null,
    gcForzado: typeof gc === 'function',
  };
}

window.__pdfHarness = { run, runEscala, runCiclos };
