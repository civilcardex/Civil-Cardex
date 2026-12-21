// Benchmark: TS vs WASM for the scalar hydraulic kernels hunterQ and
// diametroManning, 20,000 calls per case, median of 7 rounds after 1,000
// warm-up calls. "WASM + transfer" writes the inputs into linear memory on
// every call and reads them back before invoking the kernel, i.e. it pays
// the per-call copy cost a real batch-free integration would pay.
// Compiles hydraulic.wat with wabt (in memory, writes no .wasm).
// Ej: `bun wasm/geometry/benchmarkHydraulic.mjs` -> table of medians.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { hunterQ } from '../../src/modules/civilflow/utils/hunterCurve.ts';
import { diametroManning } from '../../src/modules/civilflow/utils/calcSanitaryCore.ts';

const wabt = await createRequire(import.meta.url)('wabt')();
const wat = readFileSync(new URL('./hydraulic.wat', import.meta.url), 'utf8');
const parsed = wabt.parseWat('hydraulic.wat', wat);
parsed.resolveNames();
parsed.validate();
const binary = parsed.toBinary({ log: false });
const { instance } = await WebAssembly.instantiate(binary.buffer, {});
const wHunterQ = instance.exports.hunterQ;
const wDiametro = instance.exports.diametroManning;
const memoria = new Float64Array(instance.exports.memory.buffer);

const LLAMADAS = 20000;
const RONDAS = 7;
const CALENTAMIENTO = 1000;
let sumidero = 0; // evita que el JIT elimine los bucles por resultado no usado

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

// Deterministic input mixes (LCG), same family as buildAndCheck.mjs.
let semilla = 13579;
const rnd = () => {
  semilla = (semilla * 1103515245 + 12345) & 0x7fffffff;
  return semilla / 0x7fffffff;
};

// hunterQ over UC/UD in [0, 5000]; Manning over valid (Q, n, S).
const ns = Array.from({ length: LLAMADAS }, () => Math.round(rnd() * 5000000) / 1000);
const manning = Array.from({ length: LLAMADAS }, () => [
  Math.pow(10, -5 + rnd() * 5),
  0.001 + rnd() * 0.049,
  0.0005 + rnd() * 0.0995,
]);

const tsHunter = medir(() => {
  let s = 0;
  for (let i = 0; i < LLAMADAS; i++) s += hunterQ(ns[i]);
  return s;
});
const wasmHunter = medir(() => {
  let s = 0;
  for (let i = 0; i < LLAMADAS; i++) s += wHunterQ(ns[i]);
  return s;
});
const wasmHunterTransfer = medir(() => {
  let s = 0;
  for (let i = 0; i < LLAMADAS; i++) {
    memoria[0] = ns[i]; // write input, read back: the per-call copy
    s += wHunterQ(memoria[0]);
  }
  return s;
});

const tsManning = medir(() => {
  let s = 0;
  for (let i = 0; i < LLAMADAS; i++) s += diametroManning(manning[i][0], manning[i][1], manning[i][2]);
  return s;
});
const wasmManning = medir(() => {
  let s = 0;
  for (let i = 0; i < LLAMADAS; i++) s += wDiametro(manning[i][0], manning[i][1], manning[i][2]);
  return s;
});
const wasmManningTransfer = medir(() => {
  let s = 0;
  for (let i = 0; i < LLAMADAS; i++) {
    memoria[0] = manning[i][0];
    memoria[1] = manning[i][1];
    memoria[2] = manning[i][2];
    s += wDiametro(memoria[0], memoria[1], memoria[2]);
  }
  return s;
});

const fijo = (v) => v.toFixed(2).padStart(9);
console.log(
  `runtime: ${typeof Bun !== 'undefined' ? `bun ${Bun.version}` : `node ${process.version}`} · ${LLAMADAS} llamadas/caso · mediana de ${RONDAS} rondas (ms)`,
);
console.log('kernel |       TS |     WASM | WASM+transf | TS/WASM | TS/(WASM+tr) | veredicto');
for (const [nombre, ts, wasm, wasmTr] of [
  ['hunterQ', tsHunter, wasmHunter, wasmHunterTransfer],
  ['diametroManning', tsManning, wasmManning, wasmManningTransfer],
]) {
  const ratio = ts / wasm;
  const ratioTr = ts / wasmTr;
  const veredicto =
    ratioTr > 1
      ? 'WASM gana aun copiando'
      : ratio > 1
        ? 'WASM gana solo sin copiar'
        : 'WASM no gana (pow iterativo vs Math.pow nativo)';
  console.log(
    `${nombre.padEnd(15)} |${fijo(ts)} |${fijo(wasm)} |${fijo(wasmTr).padStart(12)} |${fijo(ratio)} |${fijo(ratioTr).padStart(13)} | ${veredicto}`,
  );
}
console.log(`sumidero (checksum): ${sumidero}`);
