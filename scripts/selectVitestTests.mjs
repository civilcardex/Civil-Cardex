// Selección de tests de Vitest para PR (pull request), TF-2/T-02: UNA sola pasada
// por PR. El diff contra el SHA base (base...head) se une con los tests relacionados
// y Vitest se invoca una vez. En Vitest 4.1 `vitest run` no tiene flag --related y
// `vitest list` filtra por substring de ruta (no da relacionados sin correrlos), así
// que la invocación única es `vitest related --run <filtros>`: incluye los propios
// test files cambiados y deduplica internamente. Fallback a suite completa si el
// diff toca config/setup/deps de test o hay eliminaciones/renombrados en src/**.
// El push a main (suite completa con cobertura) NO pasa por aquí: lo decide ci.yml.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Lee la salida `-z` (rutas separadas por bytes nulos) de `git diff --name-status`:
 * renombrados/copias traen dos rutas (origen, destino); el resto, una.
 * Ej: parseNameStatusZ('M\0src/a.ts\0R100\0src/b.ts\0src/c.ts\0')
 *   -> [{ estado: 'M', ruta: 'src/a.ts', rutaAnterior: null },
 *       { estado: 'R100', ruta: 'src/c.ts', rutaAnterior: 'src/b.ts' }].
 * @param {string} texto Salida cruda del diff en formato -z.
 * @returns {{ estado: string, ruta: string, rutaAnterior: string | null }[]} Entradas del diff.
 */
export function parseNameStatusZ(texto) {
  const tokens = texto.split('\0').filter((token) => token.length > 0);
  const entradas = [];
  for (let i = 0; i < tokens.length; i++) {
    const estado = tokens[i];
    if (estado.startsWith('R') || estado.startsWith('C')) {
      const rutaAnterior = tokens[++i] ?? '';
      const ruta = tokens[++i] ?? '';
      entradas.push({ estado, ruta, rutaAnterior });
    } else {
      entradas.push({ estado, ruta: tokens[++i] ?? '', rutaAnterior: null });
    }
  }
  return entradas;
}

/** Motivo de suite completa si una ruta tocada es config/setup/deps de test; null si no. */
function motivoCompleta(ruta) {
  const base = ruta.split('/').pop() ?? ruta;
  if (ruta === 'package.json' || ruta === 'package-lock.json') {
    return 'toca package.json/package-lock.json (dependencias de test)';
  }
  if (/^vitest\.config\./.test(base)) return 'toca vitest.config.* (configuración de los tests)';
  if (/^vitest\.setup\./.test(base)) return 'toca vitest.setup.* (setup global de los tests)';
  if (/^playwright\.config\./.test(base)) return 'toca playwright.config.* (configuración de Playwright)';
  return null;
}

/**
 * Decide el modo de corrida desde el diff: 'completa' (suite entera), 'relacionados'
 * (solo lo afectado vía `vitest related`) o 'ninguno' (nada que correr).
 * Ej: solo `src/a.ts` modificado -> modo 'relacionados', filtros ['src/a.ts'];
 *     `vitest.config.ts` modificado -> modo 'completa'.
 * @param {{ estado: string, ruta: string, rutaAnterior: string | null }[]} entradas Entradas del diff.
 * @returns {{ modo: string, motivos: string[], disparadores: string[], filtros: string[] }} Plan de selección.
 */
export function decidirSeleccion(entradas) {
  const motivos = [];
  const disparadores = [];
  const filtros = [];
  const vistos = new Set();
  let completa = false;
  const marcarCompleta = (motivo, ruta) => {
    completa = true;
    if (!motivos.includes(motivo)) motivos.push(motivo);
    if (ruta && !disparadores.includes(ruta)) disparadores.push(ruta);
  };

  for (const entrada of entradas) {
    const rutas = [entrada.rutaAnterior, entrada.ruta].filter(Boolean);
    for (const ruta of rutas) {
      const motivo = motivoCompleta(ruta);
      if (motivo) marcarCompleta(motivo, ruta);
    }

    const letra = entrada.estado.charAt(0);
    const enSrc = rutas.some((ruta) => ruta.startsWith('src/'));
    if ((letra === 'D' || letra === 'R') && enSrc) {
      const clase = letra === 'D' ? 'eliminación' : 'renombrado';
      const detalle = letra === 'D' ? entrada.ruta : `${entrada.rutaAnterior ?? ''} -> ${entrada.ruta}`;
      marcarCompleta(`eliminación/renombrado en src/** (${clase}: ${detalle}) que impide determinar el impacto`, entrada.ruta);
    } else if (!['A', 'M', 'C', 'T', 'D', 'R'].includes(letra)) {
      marcarCompleta(`estado de git no reconocido: ${entrada.estado} en ${entrada.ruta}`, entrada.ruta);
    }

    if (['A', 'M', 'C', 'T'].includes(letra) && entrada.ruta.startsWith('src/') && !vistos.has(entrada.ruta)) {
      vistos.add(entrada.ruta);
      filtros.push(entrada.ruta);
    }
  }

  if (completa) return { modo: 'completa', motivos, disparadores, filtros };
  // Sin código entre los filtros (p. ej. solo .css) no hay suites que correr: se
  // omite la invocación, como hacía el paso anterior con los no-.ts/.tsx. Si hay
  // código, la invocación es estricta (sin --passWithNoTests): un cambio de código
  // sin tests relacionados debe verse, no pasar en silencio con cero tests.
  const hayCodigo = filtros.some((ruta) => /\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/.test(ruta));
  if (filtros.length === 0 || !hayCodigo) {
    const motivo = filtros.length === 0
      ? 'sin cambios seleccionables en src/**'
      : 'solo archivos no-código en src/** (sin suites asociadas)';
    return { modo: 'ninguno', motivos: [motivo], disparadores, filtros };
  }
  return {
    modo: 'relacionados',
    motivos: ['diff acotado a src/** sin disparadores de suite completa'],
    disparadores,
    filtros,
  };
}

/** Parsea --base/--head/--dry-run; sin --base el plan degrada a suite completa (fail-safe). */
function leerArgumentos(argv) {
  const args = { base: '', head: 'HEAD', dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--base') args.base = argv[++i] ?? '';
    else if (argv[i] === '--head') args.head = argv[++i] ?? 'HEAD';
    else if (argv[i] === '--dry-run') args.dryRun = true;
  }
  return args;
}

/** Diff name-status con renombrados detectados, tres puntos (base...head), formato -z. */
function diferenciaGit(base, head) {
  return execFileSync(
    'git',
    ['diff', '--name-status', '-z', '--find-renames', `${base}...${head}`],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  );
}

/** Ruta al CLI (Command Line Interface) de Vitest (node_modules/vitest/vitest.mjs); null si no se resuelve. */
function rutaCliVitest() {
  try {
    const cli = join(dirname(createRequire(import.meta.url).resolve('vitest/package.json')), 'vitest.mjs');
    return existsSync(cli) ? cli : null;
  } catch {
    return null;
  }
}

/**
 * Lanza Vitest (argumentos SIN el binario: p. ej. ['related', '--run', ...filtros])
 * heredando stdio y devuelve su código de salida (1 si no arranca).
 * Se invoca el CLI con el propio node en vez de `npx`: en Windows, spawnSync sobre
 * npx.cmd sin shell devuelve EINVAL en Node >= 20.12. El fallback a npx sí lleva
 * el token 'vitest' como primer argumento.
 */
function ejecutarVitest(argumentos) {
  const cli = rutaCliVitest();
  const resultado = cli
    ? spawnSync(process.execPath, [cli, ...argumentos], { stdio: 'inherit' })
    : spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vitest', ...argumentos], { stdio: 'inherit', shell: true });
  if (resultado.error) {
    console.error(`[selectVitestTests] no se pudo lanzar Vitest: ${resultado.error.message}`);
    return 1;
  }
  return resultado.status ?? 1;
}

/**
 * Punto de entrada cuando se ejecuta como programa: sin --base, o si `git diff` falla, degrada
 * a suite completa; --dry-run solo imprime el plan (JSON en stdout, resumen en stderr) sin correr Vitest.
 * Ej: `node scripts/selectVitestTests.mjs --base <sha-base> --dry-run` -> imprime `"modo": ...` sin ejecutar tests.
 */
function principal() {
  const { base, head, dryRun } = leerArgumentos(process.argv.slice(2));
  let plan;
  if (!base) {
    plan = { modo: 'completa', motivos: ['sin SHA base: --base es obligatorio en un PR'], disparadores: [], filtros: [] };
  } else {
    try {
      plan = decidirSeleccion(parseNameStatusZ(diferenciaGit(base, head)));
    } catch (error) {
      const detalle = String(error?.message ?? error).split('\n')[0];
      plan = {
        modo: 'completa',
        motivos: [`git diff ${base}...${head} falló (${detalle}); se degrada a suite completa`],
        disparadores: [],
        filtros: [],
      };
    }
  }

  console.log(JSON.stringify({ base, head, dryRun, ...plan }, null, 2));
  console.error(`[selectVitestTests] modo=${plan.modo} motivos=${plan.motivos.join('; ')} filtros=${plan.filtros.length}`);
  if (dryRun) return 0;
  if (plan.modo === 'ninguno') {
    console.error('[selectVitestTests] sin suites seleccionadas; no se invoca Vitest');
    return 0;
  }
  if (plan.modo === 'completa') return ejecutarVitest(['run']);
  // Una única invocación: `vitest related` corre los filtros (fuentes src/** y los
  // test files cambiados, que se incluyen a sí mismos) más sus relacionados, sin
  // duplicados. Estricta a propósito: si un cambio de código no tiene relacionados,
  // Vitest sale con error y el PR se ve en rojo (nunca cero tests en silencio).
  return ejecutarVitest(['related', '--run', ...plan.filtros]);
}

const esPrincipal = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (esPrincipal) process.exitCode = principal();
