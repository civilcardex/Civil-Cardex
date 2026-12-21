// Piloto C09: protege UN módulo propietario (copia en src/, nunca el original)
// con la única herramienta de minificación ya instalada: oxc expuesto por
// rolldown (`rolldown/utils`): transformSync TS->JS + minifySync (compress,
// mangle, mangleProps). Escribe out/hunterCurve.min.js y mide bytes y tiempo.
// Ej: `node security/pilot/buildPilot.mjs` -> imprime entrada/salida y mediana.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { minifySync, transformSync } from 'rolldown/utils';

const ENTRADA = new URL('./src/hunterCurve.ts', import.meta.url);
const SALIDA = new URL('./out/hunterCurve.min.js', import.meta.url);
const fuente = readFileSync(ENTRADA, 'utf8');

// Opciones del piloto. mangleProps solo manglea propiedades con prefijo privado
// `_` (convención del repo); este módulo no tiene propiedades, así que el paso
// es inocuo aquí y la medición lo demuestra (mismo código con o sin él).
export const OPCIONES = {
  module: true,
  compress: true,
  mangle: { toplevel: true },
  mangleProps: { include: /^_/ },
};

function build() {
  const transformado = transformSync('hunterCurve.ts', fuente, { lang: 'ts' });
  if (transformado.errors.length) throw new Error(String(transformado.errors[0]));
  const minificado = minifySync('hunterCurve.js', transformado.code, OPCIONES);
  if (minificado.errors.length) throw new Error(String(minificado.errors[0]));
  return minificado.code;
}

const mediana = (valores) => {
  const orden = [...valores].sort((a, b) => a - b);
  return orden[Math.floor(orden.length / 2)];
};

// 1 build de calentamiento + 9 cronometrados (el build es determinista: el
// último código es el que se escribe; el tiempo reportado es la mediana).
build();
const tiempos = [];
let codigo = '';
for (let i = 0; i < 9; i++) {
  const inicio = performance.now();
  codigo = build();
  tiempos.push(performance.now() - inicio);
}

mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
writeFileSync(SALIDA, codigo);

const bytesEntrada = Buffer.byteLength(fuente, 'utf8');
const bytesSalida = Buffer.byteLength(codigo, 'utf8');
console.log(`entrada: ${bytesEntrada} B (src/hunterCurve.ts)`);
console.log(`salida:  ${bytesSalida} B (out/hunterCurve.min.js)`);
console.log(`reducción: ${((1 - bytesSalida / bytesEntrada) * 100).toFixed(1)} %`);
console.log(`build: mediana ${mediana(tiempos).toFixed(2)} ms (9 corridas)`);
console.log(codigo);
