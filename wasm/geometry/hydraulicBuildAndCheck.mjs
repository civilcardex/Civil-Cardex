// Builds hydraulic.wat with wabt, instantiates it and checks numeric parity
// against the TypeScript hunterCurva/hunterQ/diametroManning on 50,000
// deterministic cases (Hunter: 30,000; Manning: 20,000). Run:
//   bun wasm/geometry/hydraulicBuildAndCheck.mjs
// Exit 0 = parity within 1e-9 on every case; exit 1 = mismatch (see output).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { hunterCurva, hunterQ } from '../../src/modules/civilflow/utils/hunterCurve.ts';
import { caudalHunterLPS, diametroManning } from '../../src/modules/civilflow/utils/calcSanitaryCore.ts';

const wabt = await createRequire(import.meta.url)('wabt')();
const wat = readFileSync(new URL('./hydraulic.wat', import.meta.url), 'utf8');
const parsed = wabt.parseWat('hydraulic.wat', wat);
parsed.resolveNames();
parsed.validate();
const binary = parsed.toBinary({ log: false });
const wasmPath = new URL('./hydraulic.wasm', import.meta.url);
writeFileSync(wasmPath, binary.buffer);
console.log(`compiled: ${binary.buffer.byteLength} bytes -> wasm/geometry/hydraulic.wasm`);

const { instance } = await WebAssembly.instantiate(binary.buffer, {});
const wHunterCurva = instance.exports.hunterCurva;
const wHunterQ = instance.exports.hunterQ;
const wDiametro = instance.exports.diametroManning;
const wLn = instance.exports.ln;
const wExp = instance.exports.exp;
const wPow = instance.exports.pow;

// Deterministic LCG (same family as buildAndCheck.mjs).
let semilla = 20261221;
const rnd = () => {
  semilla = (semilla * 1103515245 + 12345) & 0x7fffffff;
  return semilla / 0x7fffffff;
};
const aEntero = (max) => Math.floor(rnd() * (max + 1));

// NaN-safe diff: both NaN (or the same Infinity) counts as diff 0.
const diffDe = (ts, wb) => {
  if (Number.isNaN(ts) && Number.isNaN(wb)) return 0;
  if (ts === wb) return 0;
  if (!Number.isFinite(ts) || !Number.isFinite(wb)) return Infinity;
  return Math.abs(ts - wb);
};
const registrar = (estado, nombre, ts, wb, entrada) => {
  const d = diffDe(ts, wb);
  if (d > estado.max) {
    estado.max = d;
    estado.peor = { entrada, ts, wb };
  }
  if (d > 1e-9) estado.fallos++;
};

// --- Hunter cases: 30,000 -------------------------------------------------
// Explicit edges first (breakpoint 239/240/241, zero, negatives, extremes,
// NaN/Infinity), then a deterministic sweep of every integer in 0..5000,
// then seeded fractions in [-100, 5000] up to 30,000 cases.
const casosN = [
  -5000, -1000, -241, -240, -239, -1, -0.5, -1e-9, 0, 1e-9, 0.001, 0.01,
  0.1, 0.5, 1, 2, 3.7, 40, 60, 100, 238, 238.5, 239, 239.0000001, 239.5,
  239.9999999, 240, 240.0000001, 240.5, 241, 242, 300, 1000, 4999, 5000,
  5000.5, 10000, 1e6, Number.NaN, Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
];
for (let n = 0; n <= 5000; n++) casosN.push(n);
semilla = 777;
while (casosN.length < 30000) {
  const r = rnd();
  if (r < 0.6) casosN.push(Math.round(rnd() * 5000000) / 1000); // [0, 5000] a 3 decimales
  else if (r < 0.8) casosN.push(aEntero(5000)); // enteros
  else casosN.push(-Math.round(rnd() * 100000) / 1000); // negativos [-100, 0]
}
casosN.length = 30000;

const estCurva = { max: 0, peor: null, fallos: 0 };
const estQ = { max: 0, peor: null, fallos: 0 };
const estAlias = { max: 0, peor: null, fallos: 0 };
for (const n of casosN) {
  registrar(estCurva, 'hunterCurva', hunterCurva(n), wHunterCurva(n), n);
  registrar(estQ, 'hunterQ', hunterQ(n), wHunterQ(n), n);
  registrar(estAlias, 'caudalHunterLPS', caudalHunterLPS(n), wHunterCurva(n), n);
}
console.log(`hunter cases: ${casosN.length}, max abs diff hunterCurva: ${estCurva.max}, hunterQ: ${estQ.max}, caudalHunterLPS(alias): ${estAlias.max}`);
if (estCurva.peor) console.log('worst hunterCurva:', JSON.stringify(estCurva.peor));
if (estQ.peor) console.log('worst hunterQ:', JSON.stringify(estQ.peor));

// --- Manning cases: 20,000 ------------------------------------------------
// Explicit edges (zeros, negatives, NaN/Infinity, tiny/huge valid values),
// then seeded valid (Q in [1e-5, 1] m3/s log-spread, n in (0, 0.05],
// S in (0, 0.1]) and invalid (one parameter <= 0) mixes up to 20,000 cases.
const casosM = [
  [0, 0.009, 0.01], [0.003, 0, 0.01], [0.003, 0.009, 0], [-0.003, 0.009, 0.01],
  [0.003, -0.009, 0.01], [0.003, 0.009, -0.01], [1e-9, 0.009, 0.01],
  [1e-6, 0.009, 0.001], [0.1, 0.05, 0.1], [1, 0.05, 0.0005],
  [0.003, 0.009, 0.01], [0.0078, 0.009, 0.01], [0.0001, 0.009, 0.05],
  [Number.NaN, 0.009, 0.01], [0.003, Number.NaN, 0.01], [0.003, 0.009, Number.NaN],
  [Number.POSITIVE_INFINITY, 0.009, 0.01], [0.003, Number.POSITIVE_INFINITY, 0.01],
  [0.003, 0.009, Number.POSITIVE_INFINITY], [-1, -1, -1], [0, 0, 0],
];
semilla = 424242;
while (casosM.length < 20000) {
  const r = rnd();
  if (r < 0.7) {
    const q = Math.pow(10, -5 + rnd() * 5); // [1e-5, 1]
    const nn = 0.001 + rnd() * 0.049; // (0.001, 0.05]
    const s = 0.0005 + rnd() * 0.0995; // (0.0005, 0.1]
    casosM.push([q, nn, s]);
  } else if (r < 0.85) {
    casosM.push([aEntero(10) / 1000, 0.004 + rnd() * 0.04, 0.001 + rnd() * 0.09]);
  } else {
    // Inválido: un parámetro <= 0 (los tres guardias deben devolver 0).
    const q = aEntero(10) / 1000;
    const nn = 0.004 + rnd() * 0.04;
    const s = 0.001 + rnd() * 0.09;
    const k = aEntero(2);
    const malo = -rnd() * 10;
    casosM.push(k === 0 ? [malo, nn, s] : k === 1 ? [q, malo, s] : [q, nn, malo]);
  }
}
casosM.length = 20000;

const estM = { max: 0, peor: null, fallos: 0 };
for (const [q, nn, s] of casosM) {
  registrar(estM, 'diametroManning', diametroManning(q, nn, s), wDiametro(q, nn, s), [q, nn, s]);
}
console.log(`manning cases: ${casosM.length}, max abs diff diametroManning: ${estM.max}`);
if (estM.peor) console.log('worst manning:', JSON.stringify(estM.peor));

// --- Helper kernels ln/exp/pow against the JS natives (characterization) --
semilla = 99;
let maxLn = 0, maxExp = 0, maxPow = 0;
let peorLn = null, peorExp = null, peorPow = null;
for (let i = 0; i < 5000; i++) {
  const x = Math.pow(10, -6 + rnd() * 10); // [1e-6, 1e4]
  const dLn = diffDe(Math.log(x), wLn(x));
  if (dLn > maxLn) { maxLn = dLn; peorLn = { x, ts: Math.log(x), wb: wLn(x) }; }
  const t = (rnd() * 2 - 1) * 10; // [-10, 10]
  const dExp = diffDe(Math.exp(t), wExp(t));
  if (dExp > maxExp) { maxExp = dExp; peorExp = { t, ts: Math.exp(t), wb: wExp(t) }; }
  const y = rnd() * 2; // [0, 2)
  const dPow = diffDe(Math.pow(x, y), wPow(x, y));
  if (dPow > maxPow) { maxPow = dPow; peorPow = { x, y, ts: Math.pow(x, y), wb: wPow(x, y) }; }
}
console.log(`helper kernels (5,000 cases each): max abs diff ln ${maxLn}, exp ${maxExp}, pow ${maxPow}`);
if (peorLn) console.log('worst ln:', JSON.stringify(peorLn));
if (peorExp) console.log('worst exp:', JSON.stringify(peorExp));
if (peorPow) console.log('worst pow:', JSON.stringify(peorPow));

const fallos = estCurva.fallos + estQ.fallos + estAlias.fallos + estM.fallos;
console.log(`total cases: ${casosN.length + casosM.length}, cases over 1e-9: ${fallos}`);
if (fallos > 0) {
  console.error('PARITY FAILED (tolerance 1e-9)');
  process.exit(1);
}
console.log('PARITY OK');
