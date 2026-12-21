// Guard de ciclos de importación de VALOR en src/ (A16): un módulo A que importa un
// valor de B y B que importa un valor de A se inicializa en orden no determinista y
// rompe tree-shaking por destino. Los imports solo-tipo (`import type` / `export type`)
// se borran al compilar y NO cuentan como ciclo de ejecución.
// Ej: `node scripts/checkCycles.mjs` -> sale 0 si no hay ciclos de valor, 1 si los hay
// (los lista por stderr) y 2 si src/ no existe. La función pura `encontrarCiclos`
// decide sobre un grafo en memoria (sin disco), así que es testeable sin tocar src/.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const EXTS = ['.ts', '.tsx'];

/**
 * Componentes fuertemente conexas con ciclo de valor en un grafo de adyacencia.
 * @param {Map<string, string[]>} grafo destino -> importados (rutas).
 * @returns {string[][]} SCC (Strongly Connected Components) con ciclo: más de un archivo o auto-referencia.
 */
export function encontrarCiclos(grafo) {
  const indices = new Map();
  const bajo = new Map();
  const pila = [];
  const enPila = new Set();
  const sccs = [];
  let contador = 0;
  const tarjan = (v) => {
    indices.set(v, contador);
    bajo.set(v, contador);
    contador++;
    pila.push(v);
    enPila.add(v);
    for (const w of grafo.get(v) ?? []) {
      if (!grafo.has(w)) continue;
      if (!indices.has(w)) {
        tarjan(w);
        bajo.set(v, Math.min(bajo.get(v), bajo.get(w)));
      } else if (enPila.has(w)) {
        bajo.set(v, Math.min(bajo.get(v), indices.get(w)));
      }
    }
    if (bajo.get(v) === indices.get(v)) {
      const scc = [];
      let w;
      do {
        w = pila.pop();
        enPila.delete(w);
        scc.push(w);
      } while (w !== v);
      sccs.push(scc);
    }
  };
  for (const v of grafo.keys()) if (!indices.has(v)) tarjan(v);
  return sccs.filter((s) => s.length > 1 || (grafo.get(s[0]) ?? []).includes(s[0]));
}

function esSoloTipo(nodo) {
  const declarado = ts.isImportDeclaration(nodo) ? nodo.importClause : nodo;
  if (!declarado) return false; // import './inicializar'
  if (declarado.isTypeOnly) return true;
  if (declarado.name) return false; // El import por defecto también aporta un valor.
  const grupo = declarado.namedBindings ?? declarado.exportClause;
  return !!grupo?.elements?.length && grupo.elements.every((item) => item.isTypeOnly);
}

/** Extrae los especificadores relativos de valor de un archivo (ignora solo-tipo,
 *  dinámicos y no relativos). Ej: "import type { X } from './a'" -> []. */
export function importadosDeValor(texto, archivo = 'modulo.ts') {
  const fuente = ts.createSourceFile(archivo, texto, ts.ScriptTarget.Latest);
  const salidas = [];
  for (const nodo of fuente.statements) {
    if (!ts.isImportDeclaration(nodo) && !ts.isExportDeclaration(nodo)) continue;
    const ruta = nodo.moduleSpecifier;
    if (!ruta || !ts.isStringLiteral(ruta) || !ruta.text.startsWith('.')) continue;
    if (!esSoloTipo(nodo)) salidas.push(ruta.text);
  }
  return salidas;
}

function resolverImport(archivo, espec) {
  const base = resolve(dirname(archivo), espec);
  const candidatos = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ];
  return candidatos.find((c) => existsSync(c) && EXTS.includes(extname(c))) ?? null;
}

function listarFuentes(raiz) {
  const archivos = [];
  const rec = (dir) => {
    for (const nombre of readdirSync(dir)) {
      const p = join(dir, nombre);
      const st = statSync(p);
      if (st.isDirectory()) {
        if (nombre !== 'node_modules' && nombre !== '__tests__' && !nombre.startsWith('.')) rec(p);
      } else if (EXTS.includes(extname(nombre)) && !/\.(test|spec)\./.test(nombre)) {
        archivos.push(p);
      }
    }
  };
  rec(raiz);
  return archivos;
}

function construirGrafo(raiz) {
  const archivos = listarFuentes(raiz);
  const grafo = new Map(archivos.map((a) => [a, []]));
  for (const a of archivos) {
    const texto = readFileSync(a, 'utf8');
    for (const espec of importadosDeValor(texto, a)) {
      const destino = resolverImport(a, espec);
      if (destino && grafo.has(destino)) grafo.get(a).push(destino);
    }
  }
  return { grafo, archivos };
}

function main() {
  const raiz = resolve(join(dirname(fileURLToPath(import.meta.url)), '..', 'src'));
  if (!existsSync(raiz)) {
    console.error(`[checkCycles] Directorio no encontrado: ${raiz}`);
    process.exit(2);
  }
  const { grafo, archivos } = construirGrafo(raiz);
  const ciclos = encontrarCiclos(grafo);
  if (ciclos.length) {
    console.error(
      `[checkCycles] ${ciclos.length} ciclo(s) de valor en ${archivos.length} archivo(s) de src/:`,
    );
    for (const scc of ciclos) {
      console.error(
        `  ${scc.length} archivo(s): ${scc.map((p) => relative(raiz, p)).join(' <-> ')}`,
      );
    }
    process.exit(1);
  }
  console.log(`[checkCycles] OK — ${archivos.length} archivo(s) de src/, sin ciclos de valor.`);
}

// Solo CLI al ejecutar directamente (no al importar las funciones puras desde los tests).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
