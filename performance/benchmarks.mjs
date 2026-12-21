// Micro-benchmarks de funciones puras de cálculo + loopEndToEnd sintético.
// Uso: bun performance/benchmarks.mjs [--max-perfil=XL]
// Salida: JSON por stdout y SIEMPRE en performance/baselines/latest.json (resultado
// de la última corrida; el baseline versionado que usa el CI es reference.json).
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import os from 'node:os';
import { escenarios, escenariosDedicados, casoRci } from './scenarios.mjs';
import { escenariosExports } from './exports.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { hunterCurva, hunterQ } from '../src/modules/civilflow/utils/hunterCurve.ts';
import {
  caudalHunterLPS,
  diametroManning,
  manning_SAN,
} from '../src/modules/civilflow/utils/calcSanitaryCore.ts';
import { renouardByType } from '../src/modules/civilflow/utils/gasUtils.ts';
import { generarRedDeterminista, ORDEN_PERFILES } from './generators.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(dir, '..');

function afirmar(condicion, mensaje) {
  if (!condicion) throw new Error(`assert: ${mensaje}`);
}

function redondear(x, decimales) {
  const f = 10 ** decimales;
  return Math.round(x * f) / f;
}

function mediana(valores) {
  const ord = [...valores].sort((a, b) => a - b);
  const mid = Math.floor(ord.length / 2);
  return ord.length % 2 ? ord[mid] : (ord[mid - 1] + ord[mid]) / 2;
}

/** Corre `fn` (devuelve checksum) `reps` veces y reporta la mediana por rep.
 *  Con `presupuestoMs`, corta las repeticiones al agotarlo (casos pesados: 1 rep
 *  medida es mejor que recortar el caso; `reps` refleja las reps realmente medidas). */
function medir(nombre, perfil, fn, ops, reps, { presupuestoMs = Infinity } = {}) {
  const inicio=performance.now();
  const referencia=fn();
  const primeraMs=performance.now()-inicio;
  afirmar(Number.isFinite(referencia),nombre+' no finito');
  const tiempos = [];
  let checksum = 0;
  const medicionInicio = performance.now();
  for (let r = 0; r < reps; r++) {
    const t0 = performance.now();
    checksum = fn();
    tiempos.push(performance.now() - t0);
    afirmar(checksum===referencia, nombre+' no determinista');
    if (performance.now() - medicionInicio > presupuestoMs) break;
  }
  return {
    nombre,
    perfil,
    ops,
    primeraMs:redondear(primeraMs,3),
    minMs:redondear(Math.min(...tiempos),3),
    maxMs:redondear(Math.max(...tiempos),3),
    reps: tiempos.length,
    medianaMs: redondear(mediana(tiempos), 3),
    checksum: redondear(checksum, 6),
  };
}

// ─── Asserts de corrección (livianos, antes de medir) ───
function asserts() {
  let anterior = hunterQ(0);
  afirmar(anterior === 0, 'hunterQ(0) debe ser 0');
  // Quiebre conocido en 240 (NO monótona global): la rama alta arranca por debajo
  // de la baja (hunterQ(239)=5.020 -> hunterQ(240)=4.522); fijado por hunterCurve.test.ts.
  afirmar(
    hunterQ(239) === 5.02 && hunterQ(240) === 4.522,
    'quiebre en 240 cambió (ver hunterCurve.ts)',
  );
  for (let n = 1; n <= 1000; n++) {
    const actual = hunterQ(n);
    if (n !== 240) {
      afirmar(actual >= anterior, `hunterQ decreció en n=${n}: ${anterior} -> ${actual}`);
    }
    anterior = actual;
  }
  afirmar(caudalHunterLPS(0) === 0, 'caudalHunterLPS(0) debe ser 0');
  for (const q of [0.001, 0.003, 0.01, 0.05]) {
    for (const s of [0.005, 0.01, 0.02]) {
      const d = diametroManning(q, manning_SAN, s);
      afirmar(Number.isFinite(d) && d > 0, `diametroManning(${q}, ${manning_SAN}, ${s}) = ${d}`);
    }
  }
  afirmar(renouardByType({}, 'gn') === 0, 'renouardByType({}) debe ser 0');
  afirmar(renouardByType({ est4: 2 }, 'gn') > 0, 'renouardByType GN debe ser > 0');
  // Determinismo del generador: misma semilla => misma red (XS, barato).
  const a = generarRedDeterminista('XS', 42);
  const b = generarRedDeterminista('XS', 42);
  afirmar(JSON.stringify(a) === JSON.stringify(b), 'generarRedDeterminista no es determinista');
  afirmar(a.aparatos.length === 10 && a.tramos.length === 25, 'perfil XS: 10 aparatos / 25 tramos');
}

function microBenchmarks() {
  const resultados = [];
  const N = 20000;
  const entradasN = Array.from({ length: N }, (_, i) => i % 1001);
  const caudalQ = [0.001, 0.003, 0.01, 0.05];
  const pendientes = [0.005, 0.01, 0.02];

  resultados.push(
    medir(
      'hunterCurve.hunterQ',
      'micro',
      () => entradasN.reduce((s, n) => s + hunterQ(n), 0),
      N,
      7,
    ),
  );
  resultados.push(
    medir(
      'hunterCurve.hunterCurva',
      'micro',
      () => entradasN.reduce((s, n) => s + hunterCurva(n), 0),
      N,
      7,
    ),
  );
  resultados.push(
    medir(
      'calcSanitaryCore.caudalHunterLPS',
      'micro',
      () => entradasN.reduce((s, ud) => s + caudalHunterLPS(ud), 0),
      N,
      7,
    ),
  );
  resultados.push(
    medir(
      'calcSanitaryCore.diametroManning',
      'micro',
      () => {
        let s = 0;
        for (let i = 0; i < N; i++) {
          s += diametroManning(
            caudalQ[i % caudalQ.length],
            manning_SAN,
            pendientes[i % pendientes.length],
          );
        }
        return s;
      },
      N,
      7,
    ),
  );
  const conteosGas = { est4: 2, cal11: 1 };
  const N_GAS = 5000;
  resultados.push(
    medir(
      'gasUtils.renouardByType(gn)',
      'micro',
      () => {
        let s = 0;
        for (let i = 0; i < N_GAS; i++) s += renouardByType(conteosGas, 'gn');
        return s;
      },
      N_GAS,
      7,
    ),
  );
  resultados.push(
    medir(
      'gasUtils.renouardByType(glp)',
      'micro',
      () => {
        let s = 0;
        for (let i = 0; i < N_GAS; i++) s += renouardByType(conteosGas, 'glp');
        return s;
      },
      N_GAS,
      7,
    ),
  );
  return resultados;
}

/** Loop sintético: aparatos en orden (ya vienen agrupados por tramoId contiguo),
 *  acumula UC/UD y por cada tramo llama caudalHunterLPS + diametroManning. */
function loopEndToEnd(red) {
  return () => {
    let acumUc = 0;
    let acumUd = 0;
    let suma = 0;
    let idx = 0;
    for (const tramo of red.tramos) {
      while (idx < red.aparatos.length && red.aparatos[idx].tramoId === tramo.id) {
        acumUc += red.aparatos[idx].uc;
        acumUd += red.aparatos[idx].ud;
        idx++;
      }
      const qLps = caudalHunterLPS(acumUd);
      suma += qLps + diametroManning(qLps / 1000, manning_SAN, tramo.pendiente);
    }
    if (idx !== red.aparatos.length)
      throw new Error('loopEndToEnd: aparatos fuera de orden por tramoId');
    return suma + acumUc; // acumUc entra al checksum como huella del recorrido completo
  };
}

function leerMaxPerfil(argv) {
  let max = 'XXL';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      console.log('Uso: bun performance/benchmarks.mjs [--max-perfil=<XS|S|M|L|XL|XXL>]');
      process.exit(0);
    }
    if (arg === '--max-perfil' && argv[i + 1]) max = argv[++i];
    else if (arg.startsWith('--max-perfil=')) max = arg.slice('--max-perfil='.length);
  }
  const idx = ORDEN_PERFILES.indexOf(max);
  if (idx < 0) {
    throw new Error(`--max-perfil inválido: ${max}. Válidos: ${ORDEN_PERFILES.join(', ')}`);
  }
  return ORDEN_PERFILES.slice(0, idx + 1);
}

function headActual() {
  try {
    return execSync('git rev-parse HEAD', { cwd: raiz, encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

async function main() {
  asserts();
  const perfiles = leerMaxPerfil(process.argv.slice(2));
  const resultados = [...microBenchmarks(),medir('rci.compute','micro',casoRci,1,7)];

  for (const perfil of perfiles) {
    const red = generarRedDeterminista(perfil, 12345);
    const ops = red.aparatos.length + red.tramos.length * 2;
    resultados.push(medir(`loopEndToEnd.${perfil}`, perfil, loopEndToEnd(red), ops, 5));
    resultados.push(...escenarios(perfil, medir));
  }
  resultados.push(...escenariosDedicados(medir));
  resultados.push(...(await escenariosExports()));

  const entorno={bun:Bun.version,plataforma:os.platform(),arch:os.arch(),cpu:os.cpus()[0]?.model,ramGiB:Math.round(os.totalmem()/2**30)};
  const salida = { fecha: new Date().toISOString(), head: headActual(), entorno, resultados };
  const json = JSON.stringify(salida, null, 2);
  console.log(json);
  writeFileSync(path.join(dir,'baselines','latest.json'), `${json}\n`, {encoding:'utf8',flag:'w'});
  const archivo=process.argv.find(a=>a.startsWith('--output='))?.slice(9);
  if(archivo) writeFileSync(archivo, `${json}\n`, {encoding:'utf8',flag:'w'});
}

await main();
