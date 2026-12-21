// Benchmark C11/C13: distToPolyline de TS contra polylineDistance de WASM por
// lotes, polilíneas de 10/50/200 puntos y 20.000 llamadas por caso. El caso
// "WASM + transferencia" reescribe los puntos en memoria en CADA llamada, así
// que incluye el coste real de copiar la polilínea (no amortiza la escritura).
// Compila el WAT con wabt igual que buildAndCheck.mjs (no escribe .wasm).
// Ej: `bun wasm/geometry/benchmark.mjs` -> tabla de medianas; no falla por lentitud.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { distToPolyline } from '../../src/modules/civilflow/lib/shared/geometry.ts';

const wabt = await createRequire(import.meta.url)('wabt')();
const wat = readFileSync(new URL('./pointSegment.wat', import.meta.url), 'utf8');
const parsed = wabt.parseWat('pointSegment.wat', wat);
parsed.resolveNames();
parsed.validate();
const binary = parsed.toBinary({ log: false });
const { instance } = await WebAssembly.instantiate(binary.buffer, {});
const polylineDistance = instance.exports.polylineDistance;
const memoria = new Float64Array(instance.exports.memory.buffer);

const LLAMADAS = 20000;
const RONDAS = 7;
const CALENTAMIENTO = 1000;
let sumidero = 0; // evita que el JIT elimine los bucles por resultado no usado

// Mediana de RONDAS cronometradas; cada fn hace LLAMADAS llamadas.
function medir(fn) {
  for (let i = 0; i < CALENTAMIENTO; i++) sumidero += fn();
  const tiempos = [];
  for (let r = 0; r < RONDAS; r++) {
    const t0 = performance.now();
    sumidero += fn();
    tiempos.push(performance.now() - t0);
  }
  tiempos.sort((a, b) => a - b);
  return tiempos[Math.floor(RONDAS / 2)];
}

// Datos deterministas por caso (LCG): n puntos y un punto de consulta.
let semilla = 987654321;
const rnd = () => {
  semilla = (semilla * 1103515245 + 12345) & 0x7fffffff;
  return semilla / 0x7fffffff;
};

const filas = [];
for (const n of [10, 50, 200]) {
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = Math.round(rnd() * 200000) / 1000 - 100;
    ys[i] = Math.round(rnd() * 200000) / 1000 - 100;
  }
  const pts = Array.from({ length: n }, (_, i) => [xs[i], ys[i]]);
  const px = Math.round(rnd() * 200000) / 1000 - 100;
  const py = Math.round(rnd() * 200000) / 1000 - 100;
  // Memoria precargada una vez (para el caso sin transferencia).
  for (let i = 0; i < n; i++) {
    memoria[2 * i] = xs[i];
    memoria[2 * i + 1] = ys[i];
  }

  const ts = medir(() => {
    let s = 0;
    for (let i = 0; i < LLAMADAS; i++) s += distToPolyline([px, py], pts);
    return s;
  });
  const wasm = medir(() => {
    let s = 0;
    for (let i = 0; i < LLAMADAS; i++) s += polylineDistance(px, py, 0, n);
    return s;
  });
  const wasmTransfer = medir(() => {
    let s = 0;
    for (let i = 0; i < LLAMADAS; i++) {
      for (let k = 0; k < n; k++) {
        memoria[2 * k] = xs[k];
        memoria[2 * k + 1] = ys[k];
      }
      s += polylineDistance(px, py, 0, n);
    }
    return s;
  });
  // Solo escritura, para atribuir el coste de la transferencia.
  const escritura = medir(() => {
    for (let i = 0; i < LLAMADAS; i++) {
      for (let k = 0; k < n; k++) {
        memoria[2 * k] = xs[k];
        memoria[2 * k + 1] = ys[k];
      }
    }
    return 0;
  });

  const ratio = ts / wasm;
  const ratioTransfer = ts / wasmTransfer;
  filas.push({ n, ts, wasm, wasmTransfer, escritura, ratio, ratioTransfer });
}

const fijo = (v) => v.toFixed(2).padStart(9);
console.log(
  `runtime: ${typeof Bun !== 'undefined' ? `bun ${Bun.version}` : `node ${process.version}`} · ${LLAMADAS} llamadas/caso · mediana de ${RONDAS} rondas (ms)`,
);
console.log(' n |       TS |     WASM | WASM+transf | escritura | TS/WASM | TS/(WASM+tr) | veredicto');
for (const f of filas) {
  const veredicto =
    f.ratioTransfer > 1
      ? 'el lote amortiza la llamada aun copiando'
      : f.ratio > 1
        ? 'amortiza solo sin copiar'
        : 'WASM no gana';
  console.log(
    `${String(f.n).padStart(3)} |${fijo(f.ts)} |${fijo(f.wasm)} |${fijo(f.wasmTransfer).padStart(12)} |${fijo(f.escritura).padStart(10)} |${fijo(f.ratio)} |${fijo(f.ratioTransfer).padStart(13)} | ${veredicto}`,
  );
}
console.log(`sumidero (checksum): ${sumidero}`);
