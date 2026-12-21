// Harness de rendimiento hidráulico en el NAVEGADOR: importa las funciones puras de
// cálculo (vía Vite, E2E local) y mide cálculo por lote, long tasks, memoria JS y FPS
// dibujando un plano sintético en canvas 2D. Sin app, sin Supabase, sin cobros.
// Lo consume performance/browser/tests/hydraulic.spec.ts a través de window.__perfHarness.
import { hunterQ } from '/src/modules/civilflow/utils/hunterCurve.ts';
import {
  caudalHunterLPS,
  diametroManning,
  manning_SAN,
} from '/src/modules/civilflow/utils/calcSanitaryCore.ts';

export interface CalculoResultado {
  nombre: string;
  tramos: number;
  reps: number;
  minMs: number;
  maxMs: number;
  medianaMs: number;
  checksum: number;
}

export interface FpsResultado {
  frames: number;
  segundos: number;
  fps: number;
}

export interface LongTasksResultado {
  soportado: boolean;
  count: number;
  maxMs: number;
  totalMs: number;
}

export interface MemoriaResultado {
  soportada: boolean;
  usadaMiB?: number;
  totalMiB?: number;
  limiteMiB?: number;
}

export interface PerfResultado {
  navegador: string;
  calculo: CalculoResultado;
  fps: FpsResultado;
  longTasks: LongTasksResultado;
  memoria: MemoriaResultado;
  /** Duración del lote pesado que provoca las long tasks (ms). */
  trabajoPesadoMs: number;
}

interface Tramo {
  ud: number;
  pendiente: number;
}

interface MemoriaChromium {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}

declare global {
  interface Window {
    __perfHarness: { run: () => Promise<PerfResultado> };
  }
}

const redondear = (x: number, decimales: number): number => {
  const f = 10 ** decimales;
  return Math.round(x * f) / f;
};

/** Red sintética determinista (LCG mulberry-like): misma corrida ⇒ mismos tramos. */
function redSintetica(tramos: number, semilla = 12345): Tramo[] {
  let estado = semilla >>> 0;
  const siguiente = (): number => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 2 ** 32;
  };
  const red: Tramo[] = [];
  for (let i = 0; i < tramos; i++) {
    red.push({ ud: 1 + Math.floor(siguiente() * 50), pendiente: 0.005 + siguiente() * 0.025 });
  }
  return red;
}

/** Recorrido por tramo: acumula UD y llama a las mismas funciones del motor san. */
function lote(red: Tramo[]): number {
  let udAcum = 0;
  let suma = 0;
  for (const tramo of red) {
    udAcum += tramo.ud;
    const qLps = caudalHunterLPS(udAcum);
    suma +=
      qLps + diametroManning(qLps / 1000, manning_SAN, tramo.pendiente) * 1000 + hunterQ(udAcum);
  }
  return redondear(suma, 6);
}

const mediana = (valores: number[]): number => {
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2;
};

function medirCalculo(red: Tramo[], reps = 5): CalculoResultado {
  const referencia = lote(red);
  if (!Number.isFinite(referencia)) throw new Error('hidraulica: lote no finito');
  const tiempos: number[] = [];
  let checksum = 0;
  for (let r = 0; r < reps; r++) {
    const t0 = performance.now();
    checksum = lote(red);
    tiempos.push(performance.now() - t0);
    if (checksum !== referencia) {
      throw new Error(`hidraulica: no determinista (${referencia} -> ${checksum})`);
    }
  }
  return {
    nombre: 'hidraulica.1000tramos',
    tramos: red.length,
    reps,
    minMs: redondear(Math.min(...tiempos), 3),
    maxMs: redondear(Math.max(...tiempos), 3),
    medianaMs: redondear(mediana(tiempos), 3),
    checksum,
  };
}

/** Dibuja un plano sintético (grilla + 200 ramales + nodos) por frame en canvas 2D. */
function dibujarPlano(
  ctx: CanvasRenderingContext2D,
  ancho: number,
  alto: number,
  frame: number,
): void {
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, ancho, alto);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x < ancho; x += 40) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, alto);
  }
  for (let y = 0; y < alto; y += 40) {
    ctx.moveTo(0, y);
    ctx.lineTo(ancho, y);
  }
  ctx.stroke();
  for (let i = 0; i < 200; i++) {
    const x = 20 + (i % 20) * 58;
    const y = 20 + Math.floor(i / 20) * 60;
    ctx.strokeStyle = i % 3 === 0 ? '#38bdf8' : i % 3 === 1 ? '#f59e0b' : '#22c55e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 40, y + 22);
    ctx.lineTo(x + 16, y + 44);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x + 8, y + 18, 6, 6);
  }
  ctx.fillStyle = '#dbe4f0';
  ctx.font = '14px monospace';
  ctx.fillText(`frame ${frame}`, 12, alto - 12);
}

function medirFps(ms: number): Promise<FpsResultado> {
  const canvas = document.getElementById('plano') as HTMLCanvasElement | null;
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) throw new Error('canvas 2D no disponible');
  const inicio = performance.now();
  let frames = 0;
  return new Promise((resolve) => {
    const frame = (ahora: number): void => {
      frames++;
      dibujarPlano(ctx, canvas.width, canvas.height, frames);
      if (ahora - inicio < ms) {
        requestAnimationFrame(frame);
        return;
      }
      const segundos = (performance.now() - inicio) / 1000;
      resolve({ frames, segundos: redondear(segundos, 2), fps: redondear(frames / segundos, 1) });
    };
    requestAnimationFrame(frame);
  });
}

/** Observa long tasks (>50 ms) durante `ejecutar`; si el navegador no soporta longtask, lo reporta. */
async function medirLongTasks(ejecutar: () => Promise<void>): Promise<LongTasksResultado> {
  const duraciones: number[] = [];
  let observador: PerformanceObserver;
  try {
    observador = new PerformanceObserver((lista) => {
      for (const entrada of lista.getEntries()) duraciones.push(entrada.duration);
    });
    observador.observe({ entryTypes: ['longtask'] });
  } catch {
    return { soportado: false, count: 0, maxMs: 0, totalMs: 0 };
  }
  try {
    await ejecutar();
    // La entrada de long task se emite al CERRAR la tarea: un macrotask extra la entrega.
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    for (const entrada of observador.takeRecords()) duraciones.push(entrada.duration);
    observador.disconnect();
  }
  return {
    soportado: true,
    count: duraciones.length,
    maxMs: redondear(Math.max(0, ...duraciones), 1),
    totalMs: redondear(
      duraciones.reduce((s, d) => s + d, 0),
      1,
    ),
  };
}

function medirMemoria(): MemoriaResultado {
  const memoria = (performance as Performance & { memory?: MemoriaChromium }).memory;
  if (!memoria) return { soportada: false };
  const aMiB = (bytes: number): number => redondear(bytes / 2 ** 20, 1);
  return {
    soportada: true,
    usadaMiB: aMiB(memoria.usedJSHeapSize),
    totalMiB: aMiB(memoria.totalJSHeapSize),
    limiteMiB: aMiB(memoria.jsHeapSizeLimit),
  };
}

export async function run(): Promise<PerfResultado> {
  const estado = document.getElementById('estado');
  if (estado) estado.textContent = 'Midiendo… (≈7 s)';
  const red = redSintetica(1000);
  const calculo = medirCalculo(red);
  let fps: FpsResultado = { frames: 0, segundos: 0, fps: 0 };
  let trabajoPesadoMs = 0;
  const longTasks = await medirLongTasks(async () => {
    fps = await medirFps(5000);
    // Trabajo pesado acotado para provocar long tasks medibles del motor de cálculo.
    // En un macrotask (setTimeout): el Long Tasks API no atribuye microtareas sueltas.
    await new Promise<void>((resolve) => {
      setTimeout(() => {
        const t0 = performance.now();
        lote(redSintetica(300_000));
        trabajoPesadoMs = redondear(performance.now() - t0, 1);
        resolve();
      }, 0);
    });
  });
  const memoria = medirMemoria();
  const resultado: PerfResultado = {
    navegador: navigator.userAgent,
    calculo,
    fps,
    longTasks,
    memoria,
    trabajoPesadoMs,
  };
  if (estado) estado.textContent = `Listo: ${JSON.stringify(resultado)}`;
  return resultado;
}

window.__perfHarness = { run };
