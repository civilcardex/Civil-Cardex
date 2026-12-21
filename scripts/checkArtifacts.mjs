// Candado de artefactos publicables (protección IP, etapas 1-2): ningún directorio
// que vaya a producción puede llevar sourcemaps (revelan el código fuente), secretos
// (.env/claves), tests ni paquetes node_modules. Además, con --target=www|docs se
// prohíben chunks del editor privado: esos destinos no deben exponer el árbol de
// rutas privadas (`incluirPrivadas` de src/App.tsx solo es true en app/DEV).
// Sin dependencias: solo node:fs.
// Ej: `node scripts/checkArtifacts.mjs dist --target=www` -> sale 0 si limpio, 1 si
// hay prohibidos (los lista por stderr) y 2 si el directorio no existe o el target
// es inválido. Sin argumento revisa `dist/` sin reglas de destino.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TARGETS = ['www', 'app', 'docs'];

// Marcadores confirmados en los dist* locales y en src/ (ver security/IP_CLASSIFICATION.md).
// WorkAreaCivilFlowPage/CivilFlowProviders: nombres de chunk del árbol privado que quedan
// como strings del mapa de precarga `__vite__mapDeps` en el índice y en los chunks que los
// referencian (src/App.tsx líneas 26 y 143). `fc_planos_ramales` se descartó: vive en
// src/lib/database.types.ts y ramalTypes.ts, pero ningún dist* local lo contiene.
export const MARCADORES_EDITOR_PRIVADO = ['WorkAreaCivilFlowPage', 'CivilFlowProviders'];

// Chunk JS servido desde assets/ (Vite emite .js; .mjs por si un build cambia).
function esChunkJs(rutaNormalizada) {
  return /(^|\/)assets\/.+\.m?js$/i.test(rutaNormalizada);
}

/**
 * Marca rutas prohibidas en un artefacto publicable. Ej: `assets/index.js.map`
 * queda prohibido por sourcemap; `assets/index-abc.js` pasa limpio. Con
 * `opciones.target` 'www' o 'docs' también prohíbe chunks de assets/ cuyo
 * contenido (en `opciones.contenidos`) traiga marcadores del editor privado.
 * @param {string[]} rutas rutas relativas (con `/` o `\`) a clasificar
 * @param {{ target?: 'www'|'app'|'docs', contenidos?: Record<string, string> }} [opciones]
 *   target: destino a publicar; contenidos: ruta -> texto del archivo (solo lo lee
 *   el CLI en disco, la función pura no toca el sistema de archivos)
 * @returns {{ prohibidos: { ruta: string, motivo: string }[], total: number }}
 */
export function clasificarArtefactos(rutas, opciones = {}) {
  const lista = rutas ?? [];
  const target = TARGETS.includes(opciones.target) ? opciones.target : undefined;
  const restringirEditor = target === 'www' || target === 'docs';
  const contenidos = new Map(
    Object.entries(opciones.contenidos ?? {}).map(([ruta, texto]) => [
      String(ruta).replace(/\\/g, '/'),
      String(texto),
    ]),
  );
  const prohibidos = [];
  for (const rutaOriginal of lista) {
    const ruta = String(rutaOriginal);
    const rutaNormalizada = ruta.replace(/\\/g, '/');
    const segmentos = rutaNormalizada.split('/').filter(Boolean);
    const nombre = (segmentos.at(-1) ?? '').toLowerCase();
    let motivo = null;
    if (segmentos.includes('__tests__') || segmentos.includes('node_modules'))
      motivo = 'segmento __tests__/node_modules prohibido en artefacto publicable';
    else if (nombre.startsWith('.env') || /\.(pem|key|p12)$/.test(nombre))
      motivo = 'posible secreto (.env*/*.pem/*.key/*.p12) prohibido en artefacto publicable';
    else if (nombre.endsWith('.map'))
      motivo = 'sourcemap (*.map) prohibido en producción: revela el código fuente';
    else if (/\.(test|spec)\./.test(nombre))
      motivo = 'archivo de test (*.test.*/*.spec.*) prohibido en artefacto publicable';
    else if (restringirEditor && esChunkJs(rutaNormalizada)) {
      const contenido = contenidos.get(rutaNormalizada);
      const marcador =
        typeof contenido === 'string'
          ? MARCADORES_EDITOR_PRIVADO.find((m) => contenido.includes(m))
          : undefined;
      if (marcador)
        motivo = `chunk de editor privado en destino ${target}: contiene «${marcador}» (ver security/IP_CLASSIFICATION.md)`;
    }
    if (motivo) prohibidos.push({ ruta, motivo });
  }
  return { prohibidos, total: lista.length };
}

// Lista archivos recursivo como rutas relativas con `/` (legibles en cualquier SO).
function listarRutas(dirAbs) {
  const rutas = [];
  const visitados = new Set();
  const recorrer = (actual, prefijo) => {
    const real = realpathSync(actual);
    if (visitados.has(real)) return; // corta ciclos de enlaces simbólicos
    visitados.add(real);
    for (const entrada of readdirSync(actual, { withFileTypes: true })) {
      const rel = prefijo ? `${prefijo}/${entrada.name}` : entrada.name;
      const abs = join(actual, entrada.name);
      let st;
      try {
        st = statSync(abs);
      } catch {
        continue; // enlace roto: no es publicable ni escaneable
      }
      if (st.isDirectory()) recorrer(abs, rel);
      else rutas.push(rel);
    }
  };
  recorrer(dirAbs, '');
  return rutas;
}

function main() {
  const posicionales = [];
  let target;
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--target=')) target = arg.slice('--target='.length);
    else posicionales.push(arg);
  }
  if (target !== undefined && !TARGETS.includes(target)) {
    console.error(
      `[checkArtifacts] Target inválido: ${target}. Usa --target=${TARGETS.join('|')} o omítelo.`,
    );
    process.exit(2);
  }
  const arg = posicionales[0] ?? 'dist';
  const dirAbs = resolve(process.cwd(), arg);
  let esDir = false;
  try {
    esDir = existsSync(dirAbs) && statSync(dirAbs).isDirectory();
  } catch {
    esDir = false;
  }
  if (!esDir) {
    console.error(
      `[checkArtifacts] Directorio no encontrado o no es carpeta: ${arg} (resuelto: ${dirAbs}). ` +
        'Compila primero el artefacto o pasa una ruta válida, ej: node scripts/checkArtifacts.mjs dist-www',
    );
    process.exit(2);
  }
  const rutas = listarRutas(dirAbs);
  // Solo www/docs aplican la regla de editor privado, y solo hace falta leer JS de assets/.
  const contenidos = {};
  if (target === 'www' || target === 'docs') {
    for (const ruta of rutas) {
      if (esChunkJs(ruta)) contenidos[ruta] = readFileSync(join(dirAbs, ruta), 'utf8');
    }
  }
  const { prohibidos, total } = clasificarArtefactos(rutas, { target, contenidos });
  if (prohibidos.length) {
    console.error(
      `[checkArtifacts] ${prohibidos.length} artefacto(s) prohibido(s) en ${arg}` +
        `${target ? ` (target ${target})` : ''} (de ${total}):`,
    );
    for (const p of prohibidos) console.error(`  ${p.ruta} — ${p.motivo}`);
    process.exit(1);
  }
  console.log(
    `[checkArtifacts] OK — ${total} archivo(s) en ${arg}` +
      `${target ? ` (target ${target})` : ''}, sin sourcemaps, secretos, tests` +
      `${target === 'www' || target === 'docs' ? ' ni chunks del editor privado' : ''}.`,
  );
}

// Solo correr como CLI (no al importar la función pura desde los tests).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
