/**
 * Puerta de control del deploy: la versión esperada es el mayor prefijo de 14 dígitos de
 * supabase/migrations/ (sin número fijo fuera del repo que pueda quedar viejo); cualquier
 * desajuste del esquema —atrasado, adelantado, contrato ausente o corte de red— aborta con exit 1.
 * Ej: `node scripts/schemaGate.mjs` imprime la versión del repo; con `--remote <SUPABASE_URL> <SUPABASE_ANON_KEY>` imprime `[schemaGate] OK` o el error accionable.
 */
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRACIONES_POR_DEFECTO = fileURLToPath(new URL('../supabase/migrations', import.meta.url));
const PATRON_MIGRACION = /^(\d{14})_.*\.sql$/;
const TIMEOUT_MS = 15000;
const REINTENTOS_RED = 2;

/**
 * Convierte una versión de esquema a bigint (entero grande exacto) sin perder precisión, o null
 * si no son solo dígitos: comparar los prefijos de 14 dígitos como Number redondearía.
 * Ej: parseVersion('20261202000008') -> 20261202000008n; parseVersion('abc') -> null.
 */
function parseVersion(valor) {
  if (typeof valor === 'bigint') return valor >= 0n ? valor : null;
  if (typeof valor === 'number') {
    return Number.isSafeInteger(valor) && valor >= 0 ? BigInt(valor) : null;
  }
  if (typeof valor === 'string') {
    const limpio = valor.trim();
    return /^\d+$/.test(limpio) ? BigInt(limpio) : null;
  }
  return null;
}

/**
 * Lista en orden ascendente los prefijos numéricos de 14 dígitos de los archivos
 * SQL (Structured Query Language) de migración en la carpeta dada, ignorando subcarpetas.
 * Ej: listarVersionesRepo('supabase/migrations') -> ['20260730000000', ..., '20261202000006'].
 * @param {string} [migrationsDir] Carpeta raíz de migraciones.
 * @returns {string[]} Prefijos de 14 dígitos ordenados de menor a mayor.
 */
export function listarVersionesRepo(migrationsDir = MIGRACIONES_POR_DEFECTO) {
  const entradas = readdirSync(migrationsDir, { withFileTypes: true });
  const prefijos = [];
  for (const entrada of entradas) {
    if (!entrada.isFile()) continue;
    const match = PATRON_MIGRACION.exec(entrada.name);
    if (match) prefijos.push(match[1]);
  }
  prefijos.sort();
  return prefijos;
}

/**
 * Devuelve la versión más alta del repositorio leyendo los archivos SQL (Structured Query Language)
 * directos de la carpeta de migraciones (ignora subcarpetas como `_retired/`).
 * Sirve como única fuente de verdad del esquema esperado para el gate de deploy.
 * Ej: versionRepoMax('supabase/migrations') -> '20261202000006'.
 * @param {string} [migrationsDir] Carpeta raíz de migraciones.
 * @returns {string} Prefijo numérico de 14 dígitos más reciente.
 */
export function versionRepoMax(migrationsDir = MIGRACIONES_POR_DEFECTO) {
  const prefijos = listarVersionesRepo(migrationsDir);
  if (prefijos.length === 0) {
    throw new Error(`No se encontraron migraciones SQL con prefijo de 14 dígitos en ${migrationsDir}`);
  }
  return prefijos[prefijos.length - 1];
}

/**
 * Normaliza una respuesta al sobre { estado, valor }: si ya es el sobre que produce
 * llamarRpc lo devuelve tal cual; un valor crudo se envuelve (null/undefined = ausente,
 * cualquier otra cosa = ok) para que los tests puedan pasar valores directos.
 * Ej: leerRespuesta('20261202000008') -> { estado: 'ok', valor: '20261202000008' }.
 */
function leerRespuesta(respuesta) {
  if (
    respuesta &&
    typeof respuesta === 'object' &&
    !Array.isArray(respuesta) &&
    (respuesta.estado === 'ok' || respuesta.estado === 'red' || respuesta.estado === 'ausente') &&
    'valor' in respuesta
  ) {
    return respuesta;
  }
  return { estado: respuesta === null || respuesta === undefined ? 'ausente' : 'ok', valor: respuesta };
}

/**
 * Compara la versión de esquema del repositorio contra lo que reporta la BD (Base de Datos)
 * remota, el RPC (Remote Procedure Call) de disponibilidad del parche de presupuestos y la
 * sonda de contratos `deployment_contratos_requeridos`. Devuelve un veredicto con mensaje
 * accionable en español para detener o habilitar el deploy.
 * versionRemota y patchDisponible aceptan el valor crudo (compatibilidad) o el sobre
 * { estado: 'ok'|'red'|'ausente', valor } que produce llamarRpc; con 'red' el mensaje
 * distingue "sin conexión" de "contrato ausente" en el destino.
 * Ej: clasificar('20261202000008', '20261202000008', true, { get_proyecto_data: true }) -> { ok: true, ... }.
 * @param {string|number|bigint} versionRepo Mayor versión presente en el repositorio.
 * @param {string|number|bigint|null|undefined|{estado:string, valor:any}} versionRemota Respuesta del RPC `deployment_schema_version`.
 * @param {boolean|string|null|undefined|{estado:string, valor:any}} patchDisponible Respuesta del RPC `cm_presupuestos_patch_disponible`.
 * @param {Record<string, boolean>|null|undefined} [contratos] Mapa nombre->existe de la sonda `deployment_contratos_requeridos`; null (destino legado sin sonda) conserva el comportamiento anterior.
 * @param {string[]} [versionesRepo] Lista opcional de prefijos del repo para enumerar migraciones posteriores.
 * @returns {{ ok: boolean, mensaje: string }}
 */
export function clasificar(versionRepo, versionRemota, patchDisponible, contratos = null, versionesRepo = []) {
  const vRepo = parseVersion(versionRepo);
  if (vRepo === null) {
    return {
      ok: false,
      mensaje:
        'Versión de repositorio inválida — verifica los prefijos de 14 dígitos en supabase/migrations/.',
    };
  }

  const respuestaVersion = leerRespuesta(versionRemota);
  const vRemota = parseVersion(respuestaVersion.valor);
  if (vRemota === null) {
    return {
      ok: false,
      mensaje:
        respuestaVersion.estado === 'red'
          ? 'Sin conexión con el destino: `deployment_schema_version` no respondió tras los reintentos (fallo de red o timeout) — revisa la URL del proyecto y vuelve a ejecutar el gate.'
          : 'Contrato ausente: `deployment_schema_version` no respondió — aplica las migraciones en el destino.',
    };
  }

  if (vRemota < vRepo) {
    const posteriores = [];
    const vistos = new Set();
    for (const p of versionesRepo) {
      const vp = parseVersion(p);
      if (vp !== null && vp > vRemota) {
        const texto = vp.toString();
        if (!vistos.has(texto)) {
          vistos.add(texto);
          posteriores.push(texto);
        }
      }
    }
    if (posteriores.length === 0) posteriores.push(vRepo.toString());
    return {
      ok: false,
      mensaje:
        `Esquema del destino atrasado (remota=${vRemota}, repo=${vRepo}). ` +
        `Migraciones sin evidencia de aplicar: ${posteriores.join(', ')}. ` +
        'Aplícalas en el SQL Editor o crea una migración nueva que bumpee `deployment_schema_version`.',
    };
  }

  if (vRemota > vRepo) {
    return {
      ok: false,
      mensaje:
        `Esquema del destino adelantado (remota=${vRemota}, repo=${vRepo}). ` +
        'El destino tiene migraciones que este checkout no conoce — no despliegues un frontend más nuevo que el esquema (o sincroniza el repo).',
    };
  }

  const respuestaPatch = leerRespuesta(patchDisponible);
  const patchOk =
    respuestaPatch.estado === 'ok' &&
    (respuestaPatch.valor === true || respuestaPatch.valor === 'true');
  if (!patchOk) {
    return {
      ok: false,
      mensaje:
        'Contrato incompleto: `cm_presupuestos_patch_disponible` no respondió true — ' +
        'el RPC cm_save_project_state_patch que exige el frontend no existe en el destino.',
    };
  }

  // Sonda de contratos (H-07): aunque la versión y el parche cuadren, el destino puede
  // carecer de OTRO contrato que el frontend llama (p. ej. tras restaurar la BD desde un
  // dump parcial). null/undefined = sonda no disponible (destino legado) -> como antes.
  if (contratos !== null && contratos !== undefined) {
    const faltantes =
      typeof contratos === 'object' && !Array.isArray(contratos)
        ? Object.entries(contratos)
            .filter(([, existe]) => existe !== true)
            .map(([nombre]) => nombre)
        : ['(la sonda respondió un formato inesperado)'];
    if (faltantes.length > 0) {
      return {
        ok: false,
        mensaje:
          `Contratos requeridos ausentes en el destino: ${faltantes.join(', ')}. ` +
          'Aplica la migración que crea ese contrato (ver supabase/migrations/) y vuelve a ejecutar el gate.',
      };
    }
  }

  return {
    ok: true,
    mensaje: `[schemaGate] OK — esquema remoto en ${vRemota} (coincide con el repo) y cm_presupuestos_patch_disponible=true.`,
  };
}

/**
 * Invoca un RPC (Remote Procedure Call) público de PostgREST sin parámetros por POST
 * con timeout de 15 s (15000 ms) y reintentos cortos ante fallos transitorios de red o 5xx.
 * Devuelve el sobre { estado, valor }: 'ok' con el valor ya parseado (un número suelto queda
 * como texto para no perder precisión de bigint), 'ausente' cuando el destino contestó algo
 * que no es una respuesta válida (404 de RPC inexistente, cuerpo vacío o JSON roto) y 'red'
 * cuando se cayó la conexión o venció el timeout tras los reintentos.
 * Nunca imprime la anon key (clave pública del cliente) en consola ni en mensajes de error.
 */
export async function llamarRpc(baseUrl, anonKey, nombreRpc) {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/rest/v1/rpc/${nombreRpc}`;
  for (let intento = 0; intento <= REINTENTOS_RED; intento += 1) {
    try {
      const respuesta = await fetch(endpoint, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
          'Content-Type': 'application/json',
        },
        body: '{}',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (respuesta.status >= 500 && intento < REINTENTOS_RED) {
        await new Promise((r) => setTimeout(r, 500 * (intento + 1)));
        continue;
      }
      if (!respuesta.ok) return { estado: 'ausente', valor: null };
      const texto = (await respuesta.text()).trim();
      if (!texto) return { estado: 'ausente', valor: null };
      if (/^\d+$/.test(texto)) return { estado: 'ok', valor: texto };
      try {
        return { estado: 'ok', valor: JSON.parse(texto) };
      } catch {
        return { estado: 'ausente', valor: null };
      }
    } catch {
      if (intento < REINTENTOS_RED) {
        await new Promise((r) => setTimeout(r, 500 * (intento + 1)));
        continue;
      }
      return { estado: 'red', valor: null };
    }
  }
  return { estado: 'red', valor: null };
}

/**
 * Modo local (sin argumentos): imprime versionRepoMax() y sale sin tocar la red. Modo --remote:
 * consulta deployment_schema_version y, solo si responde, el parche y la sonda de contratos;
 * clasificar decide y cualquier veredicto negativo termina en exit 1 (deploy detenido).
 * Ej: `node scripts/schemaGate.mjs --remote` sin URL ni clave -> uso en stderr + exit 1.
 */
async function main(args) {
  if (args.length === 0) {
    console.log(versionRepoMax());
    return;
  }

  if (args[0] !== '--remote' || args.length !== 3 || !args[1]?.trim() || !args[2]?.trim()) {
    console.error(
      'Uso: node scripts/schemaGate.mjs [--remote <SUPABASE_URL> <SUPABASE_ANON_KEY>]',
    );
    process.exit(1);
  }

  const [, baseUrl, anonKey] = args;
  const versionesRepo = listarVersionesRepo();
  if (versionesRepo.length === 0) {
    console.error(
      `No se encontraron migraciones SQL con prefijo de 14 dígitos en ${MIGRACIONES_POR_DEFECTO}`,
    );
    process.exit(1);
  }
  const versionRepo = versionesRepo[versionesRepo.length - 1];

  const respuestaVersion = await llamarRpc(baseUrl, anonKey, 'deployment_schema_version');
  let respuestaPatch = null;
  let respuestaContratos = null;
  if (respuestaVersion.estado === 'ok') {
    respuestaPatch = await llamarRpc(baseUrl, anonKey, 'cm_presupuestos_patch_disponible');
    // Sonda H-07: si el destino es legado (sin ella) responde ausente -> contratos null -> legado.
    respuestaContratos = await llamarRpc(baseUrl, anonKey, 'deployment_contratos_requeridos');
  }
  const valorSonda = respuestaContratos?.valor;
  const contratos =
    respuestaContratos?.estado === 'ok' &&
    valorSonda !== null &&
    typeof valorSonda === 'object' &&
    !Array.isArray(valorSonda)
      ? valorSonda
      : null;

  const resultado = clasificar(versionRepo, respuestaVersion, respuestaPatch, contratos, versionesRepo);
  if (resultado.ok) {
    console.log(resultado.mensaje);
    return;
  }
  console.error(resultado.mensaje);
  process.exit(1);
}

/**
 * True si este archivo es el programa ejecutado (no uno importado por un test); en Windows
 * compara la ruta sin distinguir mayúsculas de minúsculas.
 */
function esModuloPrincipal() {
  if (!process.argv[1]) return false;
  const actual = fileURLToPath(import.meta.url);
  const invocado = resolve(process.argv[1]);
  return process.platform === 'win32'
    ? actual.toLowerCase() === invocado.toLowerCase()
    : actual === invocado;
}

if (esModuloPrincipal()) {
  await main(process.argv.slice(2));
}
