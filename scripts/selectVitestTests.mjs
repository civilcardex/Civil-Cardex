// Selección de tests de Vitest para PR (pull request), TF-2/T-02: UNA sola pasada
// por PR. El diff contra el SHA base (base...head) se une con los tests relacionados
// y Vitest se invoca una vez. En Vitest 4.1 `vitest run` no tiene flag --related y
// `vitest list` filtra por substring de ruta (no da relacionados sin correrlos), así
// que la invocación única es `vitest related --run <filtros>`: incluye los propios
// test files cambiados y deduplica internamente. Fallback a suite completa si el
// diff toca config/setup/deps de test o hay eliminaciones/renombrados en src/**.
// Reparto Bun (migración por fases): los test files cambiados que estén en
// scripts/bunTests.txt corren con `bun test --parallel`; el resto sigue en la
// invocación única de Vitest related. Si Bun no arranca, todo degrada a Vitest.
// El push a main (suite completa con cobertura) NO pasa por aquí: lo decide ci.yml.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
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
  if (
    ruta === 'bun.lock' ||
    ruta === 'bunfig.toml' ||
    ruta === 'scripts/bunTests.txt' ||
    ruta === 'scripts/bunTestPreload.ts' ||
    ruta === 'scripts/bunTest.mjs'
  ) {
    return 'toca infraestructura Bun de tests (bun.lock/bunfig.toml/bunTests.txt/bunTestPreload.ts/bunTest.mjs)';
  }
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
 * Lee el manifiesto de suites migradas a Bun (scripts/bunTests.txt): una ruta por línea,
 * ignora vacías y comentarios `#`; normaliza separadores a '/'.
 * Ej: leerManifiesto('src/a.test.ts\n# nota\n') -> Set { 'src/a.test.ts' }.
 * @param {string} texto Contenido crudo del manifiesto.
 * @returns {Set<string>} Rutas migradas normalizadas.
 */
function lineasManifiesto(texto) {
  return texto
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((linea) => linea.trim().replace(/\\/g, '/'))
    .filter((linea) => linea.length > 0 && !linea.startsWith('#'));
}

export function leerManifiesto(texto) {
  return new Set(lineasManifiesto(texto));
}

/**
 * Valida el manifiesto Bun: rutas duplicadas, fuera de src/** o sin patrón de test, e
 * inexistentes en disco. Ej: dos líneas iguales -> duplicadas con esa ruta.
 * @param {string} texto Contenido crudo del manifiesto.
 * @param {(ruta: string) => boolean} existe Comprobación de existencia (inyectable en tests).
 * @returns {{ duplicadas: string[], invalidas: string[], inexistentes: string[] }} Problemas por clase.
 */
export function validarManifiesto(texto, existe) {
  const lineas = lineasManifiesto(texto);
  const conteo = new Map();
  for (const linea of lineas) conteo.set(linea, (conteo.get(linea) ?? 0) + 1);
  return {
    duplicadas: [...conteo.entries()].filter(([, n]) => n > 1).map(([ruta]) => ruta),
    invalidas: lineas.filter((ruta) => ruta.split('/').includes('..') || !/^src\/.+\.(test|spec)\.(ts|tsx)$/.test(ruta)),
    inexistentes: [...new Set(lineas)].filter((ruta) => !existe(ruta)),
  };
}

/**
 * ¿La salida de `bun --version` es un Bun apto para el reparto (--parallel + preload)?
 * Ej: '1.5.0' -> true; '1.2.9' o '' -> false.
 * @param {string} salida Salida cruda de `bun --version`.
 * @returns {boolean} True si hay versión >= 1.3 legible.
 */
export function versionBunAceptable(salida) {
  const m = String(salida || '')
    .trim()
    .match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return false;
  const mayor = Number(m[1]);
  const menor = Number(m[2]);
  return mayor > 1 || (mayor === 1 && menor >= 3);
}

/**
 * Reparte los filtros del plan: los test files que están en el manifiesto van a Bun
 * (`bun test`); todo lo demás (fuentes y tests restantes) va a Vitest related.
 * Una fuente nunca va a Bun: sus relacionados los resuelve Vitest como siempre.
 * Ej: particionarFiltros(['src/a.ts', 'src/b.test.ts'], new Set(['src/b.test.ts']))
 *   -> { bun: ['src/b.test.ts'], vitest: ['src/a.ts'] }.
 * @param {string[]} filtros Filtros del plan (rutas cambiadas).
 * @param {Set<string>} manifiesto Rutas migradas a Bun.
 * @returns {{ bun: string[], vitest: string[] }} Reparto de filtros.
 */
export function particionarFiltros(filtros, manifiesto) {
  const bun = [];
  const vitest = [];
  for (const ruta of filtros) {
    const normalizada = ruta.replace(/\\/g, '/');
    if (manifiesto.has(normalizada) && /\.(test|spec)\.(ts|tsx)$/.test(normalizada)) {
      bun.push(ruta);
    } else {
      vitest.push(ruta);
    }
  }
  return { bun, vitest };
}

/**
 * Argumentos de la invocación única de Vitest related: excluye las suites que el reparto
 * ya ejecutó en Bun, para no correrlas dos veces (H-06). Sin filtros Bun es la lista de
 * siempre. Ej: argumentosVitestRelated(['src/a.ts'], ['src/b.test.ts'])
 *   -> ['related', '--run', 'src/a.ts', '--exclude', 'src/b.test.ts'].
 * @param {string[]} filtrosVitest Filtros que resuelve Vitest related.
 * @param {string[]} filtrosBun Suites migradas que `bun test` ya ejecutó.
 * @returns {string[]} Argumentos para ejecutarVitest (sin el binario).
 */
export function argumentosVitestRelated(filtrosVitest, filtrosBun) {
  return [
    'related',
    '--run',
    ...filtrosVitest,
    // Ruta normalizada a '/' (glob de Vitest) para que el exclude case en Windows también.
    ...filtrosBun.flatMap((ruta) => ['--exclude', ruta.replace(/\\/g, '/')]),
  ];
}

/** Manifiesto Bun junto a este script + su validación; si no se puede leer, vacío sin
 *  problemas (todo Vitest, fail-safe). Las rutas se comprueban contra el cwd (raíz del repo). */
export function cargarManifiestoValidado() {
  try {
    const texto = readFileSync(new URL('./bunTests.txt', import.meta.url), 'utf8');
    return {
      manifiesto: leerManifiesto(texto),
      problemas: validarManifiesto(texto, (ruta) => existsSync(ruta)),
    };
  } catch {
    return {
      manifiesto: new Set(),
      problemas: { duplicadas: [], invalidas: [], inexistentes: [] },
    };
  }
}

/**
 * Preflight de disponibilidad (H-05): con shell:true, si Bun no está en el PATH la
 * shell sale con código != 0 SIN resultado.error — indistinguible de un test fallido.
 * Preguntar primero por `bun --version` separa «no disponible» (degrada a Vitest) de
 * «las pruebas fallaron» (bloquea, jamás se reintenta con otro motor).
 */
function bunDisponible() {
  const r = spawnSync(process.platform === 'win32' ? 'bun.cmd' : 'bun', ['--version'], {
    shell: true,
    encoding: 'utf8',
  });
  return !r.error && r.status === 0 && versionBunAceptable(r.stdout || '');
}

/**
 * Lanza `bun test --parallel` sobre las suites migradas (el preload de bunfig.toml
 * registra el módulo 'vitest'). Devuelve { status } o { error: true } si Bun no está
 * disponible (preflight) o no arranca (en ese caso principal degrada a Vitest related).
 * Un status != 0 con Bun disponible es un fallo real de pruebas: se respeta tal cual.
 */
function ejecutarBunTest(archivos) {
  if (!bunDisponible()) {
    console.error('[selectVitestTests] Bun no disponible o versión < 1.3 en PATH (preflight --version)');
    return { error: true, status: 1 };
  }
  const resultado = spawnSync(
    process.platform === 'win32' ? 'bun.cmd' : 'bun',
    ['test', '--parallel', ...archivos],
    { stdio: 'inherit', shell: true },
  );
  if (resultado.error) {
    console.error(`[selectVitestTests] no se pudo lanzar Bun test: ${resultado.error.message}`);
    return { error: true, status: 1 };
  }
  return { status: resultado.status ?? 1 };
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
  // Reparto Bun/Vitest: los test files cambiados que están en el manifiesto corren con
  // `bun test`; el resto sigue en UNA invocación `vitest related` (fuentes src/** y los
  // test files cambiados restantes, que se incluyen a sí mismos) más sus relacionados,
  // sin duplicados. Ningún test se pierde: lo que no va a Bun, lo cubre Vitest related
  // como siempre (una fuente relacionada con una suite migrada la corre Vitest).
  // Estricta a propósito: si un cambio de código no tiene relacionados, Vitest sale
  // con error y el PR se ve en rojo (nunca cero tests en silencio).
  const { manifiesto, problemas: problemasManifiesto } = cargarManifiestoValidado();
  const nProblemas =
    problemasManifiesto.duplicadas.length +
    problemasManifiesto.invalidas.length +
    problemasManifiesto.inexistentes.length;
  if (nProblemas > 0) {
    console.error(
      `[selectVitestTests] manifiesto Bun inválido (duplicadas=[${problemasManifiesto.duplicadas.slice(0, 5).join(', ')}] invalidas=[${problemasManifiesto.invalidas.slice(0, 5).join(', ')}] inexistentes=[${problemasManifiesto.inexistentes.slice(0, 5).join(', ')}]): se degrada todo el plan a Vitest related`,
    );
    return ejecutarVitest(['related', '--run', ...plan.filtros]);
  }
  const { bun: filtrosBun, vitest: filtrosVitest } = particionarFiltros(plan.filtros, manifiesto);
  let codigoBun = 0;
  if (filtrosBun.length > 0) {
    console.error(`[selectVitestTests] ${filtrosBun.length} suite(s) migrada(s) a Bun test: ${filtrosBun.join(', ')}`);
    const rb = ejecutarBunTest(filtrosBun);
    if (rb.error) {
      // Fail-safe: sin Bun disponible, Vitest related corre TODO el plan original.
      console.error('[selectVitestTests] Bun no disponible: se degrada el reparto completo a Vitest');
      return ejecutarVitest(['related', '--run', ...plan.filtros]);
    }
    codigoBun = rb.status;
  }
  if (filtrosVitest.length === 0) return codigoBun;
  const codigoVitest = ejecutarVitest(argumentosVitestRelated(filtrosVitest, filtrosBun));
  return codigoBun !== 0 ? codigoBun : codigoVitest;
}

const esPrincipal = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (esPrincipal) process.exitCode = principal();
