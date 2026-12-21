// Resiliencia simulada de infraestructura LOCAL (sin staging, sin Supabase real):
// levanta performance/load/mockServer.mjs, lo mata y lo vuelve a levantar, e inyecta
// caos de red (500, 429, timeout, reset) por su endpoint /chaos, midiendo cuánto tarda
// en recuperarse una respuesta 200. También corre el escenario k6 de caos si k6 existe.
// Uso: bun performance/resilience.mjs   (o node)
// Salida: resumen por stdout + performance/load/results/resilience.json (ignorado por git).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, '..');
const rutaMock = path.join(aqui, 'load', 'mockServer.mjs');
const rutaResultados = path.join(aqui, 'load', 'results');
const puerto = Number(process.env.PERFORMANCE_RESILIENCE_PORT || 18090);
const base = `http://127.0.0.1:${puerto}`;

let fallas = 0;
function afirmar(condicion, mensaje) {
  if (!condicion) {
    fallas++;
    console.error(`FALLA: ${mensaje}`);
  }
}

const dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Petición HTTP con timeout propio; nunca rechaza: reporta status o error. */
function peticion(ruta, { metodo = 'GET', cuerpo = null, timeoutMs = 1000 } = {}) {
  const inicio = performance.now();
  return new Promise((resolve) => {
    const req = request(
      base + ruta,
      { method: metodo, timeout: timeoutMs, headers: cuerpo ? { 'Content-Type': 'application/json' } : {} },
      (res) => {
        let datos = '';
        res.on('data', (trozo) => (datos += trozo));
        res.on('end', () =>
          resolve({ status: res.statusCode, error: null, cuerpo: datos, ms: performance.now() - inicio }),
        );
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (error) =>
      resolve({ status: 0, error: error.code || error.message, cuerpo: '', ms: performance.now() - inicio }),
    );
    if (cuerpo) req.write(cuerpo);
    req.end();
  });
}

let procesoMock = null;
function arrancarMock() {
  procesoMock = spawn(process.execPath, [rutaMock], {
    env: { ...process.env, PERFORMANCE_MOCK_PORT: String(puerto) },
    stdio: 'ignore',
    windowsHide: true,
  });
}

async function esperarSalud(limiteMs = 5000) {
  const inicio = performance.now();
  while (performance.now() - inicio < limiteMs) {
    const r = await peticion('/health', { timeoutMs: 250 });
    if (r.status === 200) return performance.now() - inicio;
    await dormir(25);
  }
  throw new Error(`el mock no respondió /health en ${limiteMs} ms`);
}

async function matarMock() {
  const proc = procesoMock;
  procesoMock = null;
  if (!proc || proc.exitCode !== null) return;
  const muerto = new Promise((resolve) => proc.once('exit', resolve));
  proc.kill();
  const termino = await Promise.race([muerto.then(() => true), dormir(1000).then(() => false)]);
  if (!termino && proc.pid) {
    // En Windows, kill() a veces no termina el hijo (visto con bun): taskkill forzado.
    spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    await Promise.race([muerto, dormir(3000)]);
  }
}

async function ponerCaos(modo) {
  const r = await peticion('/chaos', { metodo: 'POST', cuerpo: JSON.stringify({ modo }), timeoutMs: 1000 });
  if (r.status !== 200) throw new Error(`no se pudo activar el caos '${modo}': ${r.status} ${r.cuerpo}`);
}

const escenarios = [];
const recuperaciones = [];

function registrar(nombre, durante, recuperacionMs, extra = {}) {
  escenarios.push({ nombre, durante, recuperacionMs: redondear(recuperacionMs, 1), ...extra });
  recuperaciones.push(recuperacionMs);
}

const redondear = (x, decimales) => {
  const f = 10 ** decimales;
  return Math.round(x * f) / f;
};

/** Repite la petición hasta obtener 200; devuelve ms desde el inicio. */
async function esperarRecuperacion(ruta, opciones, limiteMs = 5000) {
  const inicio = performance.now();
  while (performance.now() - inicio < limiteMs) {
    const r = await peticion(ruta, opciones);
    if (r.status === 200) return performance.now() - inicio;
    await dormir(25);
  }
  return Number.NaN;
}

async function cicloMatarLevantar(repeticiones = 3) {
  for (let i = 0; i < repeticiones; i++) {
    const sano = await peticion('/health');
    afirmar(sano.status === 200, `matar/levantar ${i + 1}: /health inicial`);
    await matarMock();
    const caido = await peticion('/health', { timeoutMs: 500 });
    afirmar(caido.status === 0, `matar/levantar ${i + 1}: el mock debe fallar tras matarlo (${caido.status})`);
    const t0 = performance.now();
    arrancarMock();
    const recuperacionMs = await esperarSalud();
    const totalMs = performance.now() - t0;
    registrar(`matar-levantar#${i + 1}`, { caido: caido.error, saludMs: redondear(recuperacionMs, 1) }, totalMs);
  }
}

async function cicloCaos() {
  const casos = [
    { modo: 'error500', ruta: '/autosave', opciones: { metodo: 'POST', cuerpo: '{}' }, verificar: (r) => r.status === 500 },
    { modo: 'rate429', ruta: '/autosave', opciones: { metodo: 'POST', cuerpo: '{}' }, verificar: (r) => r.status === 429 },
    { modo: 'timeout', ruta: '/autosave', opciones: { metodo: 'POST', cuerpo: '{}', timeoutMs: 300 }, verificar: (r) => r.error === 'timeout' },
    { modo: 'reset', ruta: '/autosave', opciones: { metodo: 'POST', cuerpo: '{}' }, verificar: (r) => r.status === 0 && r.error !== null },
  ];
  for (const caso of casos) {
    await ponerCaos(caso.modo);
    const durante = await peticion(caso.ruta, caso.opciones);
    afirmar(caso.verificar(durante), `caos ${caso.modo}: respuesta inesperada ${durante.status} ${durante.error}`);
    await ponerCaos('ok');
    const recuperacionMs = await esperarRecuperacion(caso.ruta, caso.opciones);
    afirmar(!Number.isNaN(recuperacionMs), `caos ${caso.modo}: no se recuperó`);
    registrar(`caos-${caso.modo}`, { status: durante.status, error: durante.error, duranteMs: redondear(durante.ms, 1) }, recuperacionMs);
  }
}

/** k6 de caos (opcional): corre el escenario mientras este proceso alterna modos de caos. */
async function corridaK6() {
  const rutaK6 = process.env.K6_BIN || 'C:\\Program Files\\k6\\k6.exe';
  if (!existsSync(rutaK6)) {
    console.log('k6 no encontrado: se omite el escenario de caos con k6.');
    return null;
  }
  const rutaEscenario = path.join(aqui, 'load', 'chaos.js');
  const rutaResumen = path.join(rutaResultados, 'chaos-summary.json');
  const env = { ...process.env, K6_BASE_URL: base };
  const k6 = spawn(rutaK6, ['run', '--summary-export', rutaResumen, rutaEscenario], {
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  });
  const errores = [];
  k6.stderr.on('data', (trozo) => errores.push(String(trozo)));
  // Guion de caos mientras k6 corre: sano 2 s -> 500 -> 429 -> timeout -> sano a los 6.5 s.
  const tInicio = performance.now();
  const hitos = [
    [2000, 'error500'],
    [3500, 'rate429'],
    [5000, 'timeout'],
    [6500, 'ok'],
  ];
  for (const [ms, modo] of hitos) {
    const espera = ms - (performance.now() - tInicio);
    if (espera > 0) await dormir(espera);
    await ponerCaos(modo);
  }
  const codigo = await new Promise((resolve) => k6.once('exit', (c) => resolve(c)));
  await ponerCaos('ok');
  let resumen = null;
  if (existsSync(rutaResumen)) resumen = JSON.parse(readFileSync(rutaResumen, 'utf8'));
  return { codigo, resumen, stderr: errores.join('').slice(-2000) };
}

async function principal() {
  mkdirSync(rutaResultados, { recursive: true });
  arrancarMock();
  await esperarSalud();
  let k6 = null;
  try {
    await cicloMatarLevantar(3);
    await cicloCaos();
    // El k6 de caos necesita el mock vivo: el último ciclo lo deja levantado; si no, se levanta.
    if (!procesoMock || procesoMock.exitCode !== null) {
      arrancarMock();
      await esperarSalud();
    }
    k6 = await corridaK6();
  } finally {
    await matarMock();
  }
  const ordenadas = [...recuperaciones].sort((a, b) => a - b);
  const resumen = {
    fecha: new Date().toISOString(),
    entorno: { node: process.version, plataforma: process.platform, puerto },
    escenarios,
    resumen: {
      recuperacionMedianaMs: redondear(ordenadas[Math.floor(ordenadas.length / 2)], 1),
      recuperacionMaxMs: redondear(Math.max(...ordenadas), 1),
      fallas,
    },
    k6,
    noCubierto: [
      'Cuota real de localStorage/IndexedDB: jsdom no aplica cuota y aquí no hay navegador.',
      'Supabase real, RLS, edge functions y latencia de red real: requieren staging.',
      'Pérdida de datos por escritura concurrente en Postgres: fuera del mock.',
    ],
  };
  writeFileSync(path.join(rutaResultados, 'resilience.json'), `${JSON.stringify(resumen, null, 2)}\n`, 'utf8');

  console.log('| escenario | durante | recuperación (ms) |');
  console.log('| --- | --- | --- |');
  for (const e of escenarios) {
    const durante = e.durante.status !== undefined ? `status ${e.durante.status}` : String(e.durante.caido ?? '');
    console.log(`| ${e.nombre} | ${durante}${e.durante.error ? ` (${e.durante.error})` : ''} | ${e.recuperacionMs} |`);
  }
  console.log(
    `\nrecuperación mediana ${resumen.resumen.recuperacionMedianaMs} ms · máxima ${resumen.resumen.recuperacionMaxMs} ms · fallas ${fallas}`,
  );
  if (k6) console.log(`k6 de caos: exit ${k6.codigo}${k6.resumen ? ` · thresholds ${JSON.stringify(k6.resumen.root_group?.checks ?? {})}` : ''}`);
  if (fallas > 0) process.exitCode = 1;
}

await principal();
