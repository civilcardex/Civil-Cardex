// Builds pointSegment.wat with wabt, instantiates it and checks numeric parity
// against the TypeScript distToSegment. Run: bun wasm/geometry/buildAndCheck.mjs
// Exit 0 = parity within tolerance on every vector; exit 1 = mismatch (see output).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { distToPolyline, distToSegment } from '../../src/modules/civilflow/lib/shared/geometry.ts';

const wabt = await createRequire(import.meta.url)('wabt')();
const wat = readFileSync(new URL('./pointSegment.wat', import.meta.url), 'utf8');
const parsed = wabt.parseWat('pointSegment.wat', wat);
parsed.resolveNames();
parsed.validate();
const binary = parsed.toBinary({ log: false });
const wasmPath = new URL('./pointSegment.wasm', import.meta.url);
writeFileSync(wasmPath, binary.buffer);
console.log(`compiled: ${binary.buffer.byteLength} bytes -> wasm/geometry/pointSegment.wasm`);

const { instance } = await WebAssembly.instantiate(binary.buffer, {});
const distance = instance.exports.distance;
const polylineDistance = instance.exports.polylineDistance;
const memoria = new Float64Array(instance.exports.memory.buffer);

// Deterministic vectors: fixed cases (interior projection, both endpoints,
// degenerate segment, point on the segment) + seeded random ones.
const casos = [
  [
    [5, 3],
    [0, 0],
    [10, 0],
  ],
  [
    [-4, 0],
    [0, 0],
    [10, 0],
  ],
  [
    [14, 0],
    [0, 0],
    [10, 0],
  ],
  [
    [2, 2],
    [2, 2],
    [2, 2],
  ],
  [
    [7, 7],
    [7, 7],
    [7, 7],
  ],
  [
    [0, 0],
    [0, 0],
    [0, 0],
  ],
  [
    [1, 1],
    [0, 0],
    [2, 2],
  ],
  [
    [3, 0],
    [0, 0],
    [0, 5],
  ],
];
let semilla = 123456789;
const rnd = () => {
  semilla = (semilla * 1103515245 + 12345) & 0x7fffffff;
  return semilla / 0x7fffffff;
};
const coords = () => Math.round((rnd() * 200 - 100) * 1000) / 1000;
for (let i = 0; i < 2000; i++) {
  casos.push([
    [coords(), coords()],
    [coords(), coords()],
    [coords(), coords()],
  ]);
}

let maxDiff = 0;
let worst = null;
for (const [p, a, b] of casos) {
  const ts = distToSegment(p, a, b);
  const wb = distance(p[0], p[1], a[0], a[1], b[0], b[1]);
  const diff = Math.abs(ts - wb);
  if (diff > maxDiff) {
    maxDiff = diff;
    worst = { p, a, b, ts, wb };
  }
}
console.log(`cases: ${casos.length}, max abs diff: ${maxDiff}`);
if (worst) console.log('worst:', JSON.stringify(worst));
if (maxDiff > 1e-9) {
  console.error('PARITY FAILED (tolerance 1e-9)');
  process.exit(1);
}

// Batch API over linear memory: polylineDistance(px, py, ptr, n) vs distToPolyline.
// Points are f64 x,y pairs written at byte offset 0 (Float64Array index 0, 2, 4...).
let maxDiffPoli = 0;
let peorPoli = null;
let casosPoli = 0;
const aleatorio = (semillaInicial) => {
  let semilla = semillaInicial;
  return () => {
    semilla = (semilla * 1103515245 + 12345) & 0x7fffffff;
    return semilla / 0x7fffffff;
  };
};
for (const [n, semillaInicial] of [
  [2, 11],
  [3, 22],
  [5, 33],
  [10, 44],
  [50, 55],
  [200, 66],
]) {
  const rndPoli = aleatorio(semillaInicial);
  const coord = () => Math.round((rndPoli() * 200 - 100) * 1000) / 1000;
  for (let caso = 0; caso < 50; caso++) {
    const pts = Array.from({ length: n }, () => [coord(), coord()]);
    const p = [coord(), coord()];
    for (let i = 0; i < n; i++) {
      memoria[2 * i] = pts[i][0];
      memoria[2 * i + 1] = pts[i][1];
    }
    const ts = distToPolyline(p, pts);
    const wb = polylineDistance(p[0], p[1], 0, n);
    const diff = Math.abs(ts - wb);
    casosPoli++;
    if (diff > maxDiffPoli) {
      maxDiffPoli = diff;
      peorPoli = { n, p, pts: pts.slice(0, 3), ts, wb };
    }
  }
}
// Menos de 2 puntos: Infinity en ambos lados.
const poliVacia = polylineDistance(0, 0, 0, 1);
console.log(`polyline cases: ${casosPoli}, max abs diff: ${maxDiffPoli}, n<2: ${poliVacia}`);
if (peorPoli) console.log('worst polyline:', JSON.stringify(peorPoli));
if (maxDiffPoli > 1e-9 || poliVacia !== Infinity) {
  console.error('POLYLINE PARITY FAILED');
  process.exit(1);
}
console.log('PARITY OK');
