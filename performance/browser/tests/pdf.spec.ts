import { expect, test } from '@playwright/test';
import { guardarMedicion, headActual } from '../reference.ts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Rendimiento de PDF en Chromium: abre pdf.html (Vite local, E2E), genera PDFs sintéticos
 * deterministas con jspdf y mide con pdfjs-dist la carga (getDocument) y el render de la
 * primera página en canvas 2D a escala 1.5 y 3.0, para ~1.5 / ~5 / ~15 MB. Umbrales SUAVES
 * (orden de magnitud) + no-regresión contra performance/baselines/browser-pdf.json.
 * Actualizar solo con PERF_UPDATE=1.
 */

interface PdfEscalaResultado {
  escala: number;
  cargaMs: number;
  paginaMs: number;
  renderMs: number;
  anchoPx: number;
  altoPx: number;
  checksum: number;
  memoriaUsadaMiB?: number;
}

interface PdfCasoResultado {
  caso: 'ligero' | 'medio' | 'grande';
  bytes: number;
  paginas: number;
  escalas: PdfEscalaResultado[];
}

interface PdfPerfResultado {
  navegador: string;
  casos: PdfCasoResultado[];
}

interface PdfEscalaGrandeResultado {
  navegador: string;
  paginas: number;
  bytes: number;
  generacionMs: number;
  cargaMs: number;
  paginaMs: number;
  renderMs: number;
  checksum: number;
  memoriaAntesMiB?: number;
  memoriaDespuesMiB?: number;
}

interface PdfCicloResultado {
  ciclo: number;
  cargaMs: number;
  paginaMs: number;
  renderMs: number;
  checksum: number;
  memoriaAntesMiB?: number;
  memoriaTrasDestroyMiB?: number;
}

interface PdfCiclosResultado {
  navegador: string;
  paginas: number;
  bytes: number;
  ciclos: PdfCicloResultado[];
  memoriaAntesMiB?: number;
  memoriaFinalMiB?: number;
  memoriaDeltaMiB?: number | null;
  gcForzado: boolean;
}

const aqui = path.dirname(fileURLToPath(import.meta.url));
const rutaBaseline = path.resolve(aqui, '../../baselines/browser-pdf.json');

// Umbrales SUAVES por caso/escala (holgados sobre la mediana real, documentada en README).
const UMBRALES = {
  cargaMs: { ligero: 2000, medio: 2500, grande: 3000 },
  renderMs: { '1.5': 1000, '3': 1500 },
  // Tamaños objetivo: cada PDF debe caer en su banda (bytes).
  bytes: {
    ligero: [1_000_000, 2_500_000],
    medio: [4_000_000, 7_000_000],
    grande: [10_000_000, 18_000_000],
  },
};
// Tolerancia de no-regresión: una máquina compartida no debe pintar el test de rojo.
const TOLERANCIA = { cargaFactor: 2, renderFactor: 2 };

// Escala GRANDE del visor: 4600 páginas ≈ 30 MiB (≈6.8 KiB/página del generador).
// Si la corrida supera 60 s se documenta y se baja a 20 MiB (ver README).
const GRANDE = { paginas: 4600, bytesMin: 28_000_000, cargaMaxMs: 60_000, renderMaxMs: 60_000 };
// 5 ciclos abrir/cerrar: umbrales suaves por ciclo y tope de heap retenido.
const CICLOS = { n: 5, cargaMaxMs: 60_000, renderMaxMs: 60_000, heapRetenidoMaxMiB: 256 };

test('harness PDF en el navegador (carga, render, memoria)', async ({ page }, testInfo) => {
  await page.goto('/performance/browser/pdf.html');
  await page.waitForFunction(() => '__pdfHarness' in window);
  const resultado = (await page.evaluate(() =>
    (
      window as unknown as { __pdfHarness: { run: () => Promise<PdfPerfResultado> } }
    ).__pdfHarness.run(),
  )) as PdfPerfResultado;
  const registro = {
    fecha: new Date().toISOString(),
    head: headActual(),
    entorno: { plataforma: process.platform, arch: process.arch },
    umbrales: UMBRALES,
    resultados: resultado,
  };
  const referencia = guardarMedicion(testInfo, rutaBaseline, registro);

  expect(resultado.casos.map((c) => c.caso)).toEqual(['ligero', 'medio', 'grande']);
  for (const caso of resultado.casos) {
    const [min, max] = UMBRALES.bytes[caso.caso];
    expect(caso.bytes, `${caso.caso}: tamaño del PDF en bytes`).toBeGreaterThanOrEqual(min);
    expect(caso.bytes, `${caso.caso}: tamaño del PDF en bytes`).toBeLessThanOrEqual(max);
    for (const escala of caso.escalas) {
      expect(escala.cargaMs, `${caso.caso}@${escala.escala}: getDocument (ms)`).toBeLessThan(
        UMBRALES.cargaMs[caso.caso],
      );
      expect(escala.renderMs, `${caso.caso}@${escala.escala}: render (ms)`).toBeLessThan(
        UMBRALES.renderMs[String(escala.escala) as '1.5' | '3'],
      );
      expect(escala.checksum, `${caso.caso}@${escala.escala}: render no vacío`).not.toBe(0);
    }
  }

  const base = referencia();
  if (base === undefined) return;
  for (const caso of resultado.casos) {
    const casoBase = base.casos.find((c) => c.caso === caso.caso);
    if (!casoBase) throw new Error(`Falta la referencia del PDF ${caso.caso}`);
    for (const escala of caso.escalas) {
      const escalaBase = casoBase.escalas.find((e) => e.escala === escala.escala);
      if (!escalaBase) throw new Error(`Falta la referencia de ${caso.caso}@${escala.escala}`);
      expect(
        escala.cargaMs,
        `no-regresión: carga ${caso.caso}@${escala.escala}`,
      ).toBeLessThanOrEqual(escalaBase.cargaMs * TOLERANCIA.cargaFactor);
      expect(
        escala.renderMs,
        `no-regresión: render ${caso.caso}@${escala.escala}`,
      ).toBeLessThanOrEqual(escalaBase.renderMs * TOLERANCIA.renderFactor);
    }
  }
});

// Escala grande del visor: un PDF sintético de ~30 MB medido con pdfjs (getDocument +
// render de la página 1 a 1.5). Umbrales suaves; sin baseline (una sola corrida).
test('PDF grande (30 MB): carga y render del visor', async ({ page }) => {
  await page.goto('/performance/browser/pdf.html');
  await page.waitForFunction(() => '__pdfHarness' in window);
  const resultado = (await page.evaluate(
    (paginas) =>
      (
        window as unknown as {
          __pdfHarness: { runEscala: (paginas: number) => Promise<PdfEscalaGrandeResultado> };
        }
      ).__pdfHarness.runEscala(paginas),
    GRANDE.paginas,
  )) as PdfEscalaGrandeResultado;

  expect(resultado.bytes, 'tamaño del PDF (≥30 MB)').toBeGreaterThanOrEqual(GRANDE.bytesMin);
  expect(resultado.checksum, 'render no vacío').not.toBe(0);
  expect(resultado.cargaMs, 'getDocument 30 MB (ms)').toBeLessThan(GRANDE.cargaMaxMs);
  expect(resultado.renderMs, 'render página 1 (ms)').toBeLessThan(GRANDE.renderMaxMs);
  // eslint-disable-next-line no-console -- salida de la medición
  console.log(
    `[pdf-grande] ${(resultado.bytes / 2 ** 20).toFixed(1)} MiB · generación ${resultado.generacionMs} ms · carga ${resultado.cargaMs} ms · render ${resultado.renderMs} ms · heap ${resultado.memoriaDespuesMiB ?? 'n/d'} MiB`,
  );
});

// 5 ciclos abrir/cerrar del MISMO PDF con destroy() del worker en cada cierre (el
// buffer se copia por apertura, no se retiene): cada ciclo debe rendir igual y el
// heap final no puede crecer sin límite (con --expose-gc se fuerza GC tras cerrar).
test('visor PDF: 5 ciclos abrir/cerrar del mismo PDF', async ({ page }) => {
  await page.goto('/performance/browser/pdf.html');
  await page.waitForFunction(() => '__pdfHarness' in window);
  const resultado = (await page.evaluate(
    ({ paginas, ciclos }) =>
      (
        window as unknown as {
          __pdfHarness: {
            runCiclos: (paginas: number, ciclos: number) => Promise<PdfCiclosResultado>;
          };
        }
      ).__pdfHarness.runCiclos(paginas, ciclos),
    { paginas: GRANDE.paginas, ciclos: CICLOS.n },
  )) as PdfCiclosResultado;

  expect(resultado.ciclos, 'ciclos medidos').toHaveLength(CICLOS.n);
  const checksums = new Set(resultado.ciclos.map((c) => c.checksum));
  expect(checksums.size, 'los 5 ciclos pintan lo mismo').toBe(1);
  for (const ciclo of resultado.ciclos) {
    expect(ciclo.cargaMs, `ciclo ${ciclo.ciclo}: carga (ms)`).toBeLessThan(CICLOS.cargaMaxMs);
    expect(ciclo.renderMs, `ciclo ${ciclo.ciclo}: render (ms)`).toBeLessThan(CICLOS.renderMaxMs);
  }
  if (resultado.memoriaDeltaMiB !== null && resultado.memoriaDeltaMiB !== undefined) {
    expect(resultado.memoriaDeltaMiB, 'heap retenido tras 5 ciclos (MiB)').toBeLessThan(
      CICLOS.heapRetenidoMaxMiB,
    );
  }
  // eslint-disable-next-line no-console -- salida de la medición
  console.log(
    `[pdf-ciclos] cargas ${resultado.ciclos.map((c) => c.cargaMs).join('/')} ms · heap ${resultado.memoriaAntesMiB ?? 'n/d'} → ${resultado.memoriaFinalMiB ?? 'n/d'} MiB (Δ ${resultado.memoriaDeltaMiB ?? 'n/d'}; GC forzado: ${resultado.gcForzado})`,
  );
});
