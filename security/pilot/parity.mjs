// Compuerta de paridad del piloto C09: el módulo protegido (out/, minificado +
// mangleado) debe dar EXACTAMENTE lo mismo que el original (src/, copia del
// propietario) en 10.000 entradas deterministas. Corre con bun porque importa TS:
// `bun security/pilot/parity.mjs` -> exit 0 = diff máxima 0; exit 1 = divergencia.
import { hunterCurva, hunterQ } from './src/hunterCurve.ts';
import * as protegido from './out/hunterCurve.min.js';

const N = 10000;
// Casos fijos primero: bordes de la rama (n <= 0 y quiebre 240, que entra en la alta).
const fijos = [-100, -0.5, -0, 0, 0.0001, 239.9999, 240, 240.0001, 1e6];
// Resto: LCG determinista (mismos números en cada corrida) en tres escalas.
let semilla = 20261221;
const rnd = () => {
  semilla = (semilla * 1103515245 + 12345) & 0x7fffffff;
  return semilla / 0x7fffffff;
};
const entradas = [...fijos];
while (entradas.length < N) {
  const i = entradas.length;
  const r = rnd();
  const escala = i % 3 === 0 ? 5 : i % 3 === 1 ? 300 : 5000;
  entradas.push(Math.round(r * escala * 1e6) / 1e6);
}

let maxDiffCurva = 0;
let maxDiffQ = 0;
let divergencias = 0;
let peor = null;
for (const n of entradas) {
  const a = hunterCurva(n);
  const b = protegido.hunterCurva(n);
  const c = hunterQ(n);
  const d = protegido.hunterQ(n);
  const diffCurva = Math.abs(a - b);
  const diffQ = Math.abs(c - d);
  if (a !== b || c !== d) divergencias++;
  if (diffCurva > maxDiffCurva) maxDiffCurva = diffCurva;
  if (diffQ > maxDiffQ) maxDiffQ = diffQ;
  if ((diffCurva > 0 || diffQ > 0) && !peor) peor = { n, a, b, c, d };
}
console.log(`entradas: ${entradas.length}`);
console.log(`max abs diff hunterCurva: ${maxDiffCurva}`);
console.log(`max abs diff hunterQ:     ${maxDiffQ}`);
console.log(`divergencias exactas:     ${divergencias}`);
if (peor) console.log('peor caso:', JSON.stringify(peor));
if (maxDiffCurva !== 0 || maxDiffQ !== 0 || divergencias !== 0) {
  console.error('PARITY FAILED');
  process.exit(1);
}
console.log('PARITY OK (diff 0)');
