/** Exportación local verificable entre orígenes (Fase 2D de ROUTING_MIGRATION.md).
 *  Funciones puras: no leen ni escriben localStorage (almacenamiento local del
 *  navegador); reciben una vista ya cargada y devuelven estructuras nuevas.
 *  Formato v1: { version, origen, generadoEn, userId, proyectos, claves }.
 *  Solo entran datos del usuario con prefijo civilflow_* o cm_* (área local);
 *  nunca credenciales (sb-*-auth-token) ni órdenes o pedidos pendientes.
 *  Ej: `exportar({ origen: 'https://www.civilcardex.com', userId: 'u1', entradas: [...], proyectos: [...] })`.
 *  TODO(Fase 2D): la vista de revisión que use estas funciones aún no está montada
 *  en rutas (decisión de cableado pendiente; no se toca App.tsx en esta fase). */

export const VERSION_FORMATO = 1;

export type ModuloTransferencia = 'flow' | 'manage';

export interface EntradaAlmacen {
  area: 'localStorage' | 'sessionStorage';
  clave: string;
  valor: string;
}

export interface ProyectoRef {
  modulo: ModuloTransferencia;
  /** UUID (Universally Unique Identifier, identificador único universal) del proyecto. */
  proyectoId: string;
}

/** Registro de IDB (IndexedDB) en texto: clave de alcance ["userId","proyectoId"] y JSON del registro. */
export interface EntradaIdb {
  clave: string;
  valor: string;
}

/** Estado de lectura del navegador: `null` = área leída ok; texto = motivo del fallo (vacío ≠ bloqueado). */
export interface EstadoLectura {
  localStorage: string | null;
  idb: string | null;
}

export interface VistaLocal {
  origen: string;
  userId: string;
  entradas: EntradaAlmacen[];
  /** Registros recuperables de IDB (borradores CM por cuenta+proyecto); nunca PDFs binarios. */
  idb?: EntradaIdb[];
  proyectos: ProyectoRef[];
  /** Estado de lectura de cada área; si hay error, la exportación sería incompleta (no se hace en silencio). */
  lectura?: EstadoLectura;
}

export interface ExportacionLocal {
  version: number;
  origen: string;
  generadoEn: string;
  userId: string;
  proyectos: ProyectoRef[];
  claves: Record<string, string>;
  /** Opcional (compatible con v1): borradores CM de IDB autorizados de la misma cuenta. */
  idb?: EntradaIdb[];
}

export interface VistaDestino {
  userId: string;
  claves: Record<string, string>;
  idb?: EntradaIdb[];
}

export type CodigoErrorImportacion =
  | 'version-invalida'
  | 'identidad-distinta'
  | 'conflicto-usuario'
  | 'proyecto-invalido'
  | 'contenido-invalido';

export type ResultadoImportacion =
  | {
      ok: true;
      /** Claves realmente aplicables tras la fusión (exportadas SIN conflicto, ya validadas). */
      clavesAplicadas: string[];
      /** Proyectos finales del destino (unión sin duplicados). */
      proyectos: ProyectoRef[];
      /** Claves finales del destino tras aplicar (no muta la entrada). */
      clavesFinales: Record<string, string>;
      /** Claves (o `idb:<clave>`) que el destino ya tenía con OTRO valor: no se sobrescriben. */
      conflictos: string[];
      /** Registros de IDB que sí hay que escribir (ausentes en el destino). */
      idbAplicables: EntradaIdb[];
      /** Registros finales de IDB del destino tras aplicar. */
      idbFinales: EntradaIdb[];
      /** Claves exportadas AUSENTES en el destino (las que faltan por escribir). */
      faltan: string[];
    }
  | { ok: false; error: { codigo: CodigoErrorImportacion; mensaje: string } };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREFIJOS_OK = ['civilflow_', 'cm_'];
// Claves de pendingOrder/pendingPayment (lib/subscriptions): nunca salen del navegador.
const CLAVES_PENDIENTES = ['civilflow_pedido_pendiente', 'civilflow_pago_pendiente'];

function esClaveAutorizada(clave: string): boolean {
  if (clave.startsWith('sb-')) return false;
  if (CLAVES_PENDIENTES.some((c) => clave === c || clave.startsWith(`${c}_`))) return false;
  return PREFIJOS_OK.some((p) => clave.startsWith(p));
}

/** Alcance de una clave de IDB: JSON ["userId","proyectoId"] con UUID válido. Ej: '["u1","316b…"]'. */
function alcanceIdb(clave: string): { userId: string; proyectoId: string } | null {
  try {
    const p: unknown = JSON.parse(clave);
    if (!Array.isArray(p) || p.length !== 2) return null;
    const [userId, proyectoId] = p;
    if (typeof userId !== 'string' || typeof proyectoId !== 'string') return null;
    return UUID_RE.test(proyectoId) ? { userId, proyectoId } : null;
  } catch {
    return null;
  }
}

/** Valida un registro de IDB CM (StoredSnapshot de civilmanager/storage/idb.ts): JSON objeto con
 *  `k` EXACTAMENTE igual a la clave exterior, `d` objeto (Partial<CivilManagerState>), `pending`
 *  booleano, `version` texto o null, `scope` opcional (texto[] o null) y `presupuestos` opcional
 *  `{editados:[],eliminados:[]}`. Ej: `esSnapshotValido('["u1","<uuid>"]', '{"k":"[\\"u1\\",\\"<uuid>\\"]",…}')` → true. */
export function esSnapshotValido(clave: string, valor: string): boolean {
  let json: unknown;
  try {
    json = JSON.parse(valor);
  } catch {
    return false;
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) return false;
  const r = json as Record<string, unknown>;
  if (r.k !== clave) return false; // propiedad interna debe coincidir con la clave exterior
  if (!r.d || typeof r.d !== 'object' || Array.isArray(r.d)) return false;
  if (typeof r.pending !== 'boolean') return false;
  if (r.version !== undefined && !(r.version === null || typeof r.version === 'string'))
    return false;
  if (r.scope !== undefined && r.scope !== null) {
    if (!Array.isArray(r.scope) || !r.scope.every((s) => typeof s === 'string')) return false;
  }
  if (r.presupuestos !== undefined) {
    const p = r.presupuestos as Record<string, unknown> | null;
    if (!p || typeof p !== 'object' || Array.isArray(p)) return false;
    if (!Array.isArray(p.editados) || !p.editados.every((s) => typeof s === 'string')) return false;
    if (!Array.isArray(p.eliminados) || !p.eliminados.every((s) => typeof s === 'string'))
      return false;
  }
  return true;
}

function esProyectoValido(p: unknown): p is ProyectoRef {
  if (!p || typeof p !== 'object') return false;
  const r = p as Record<string, unknown>;
  return (
    (r.modulo === 'flow' || r.modulo === 'manage') &&
    typeof r.proyectoId === 'string' &&
    UUID_RE.test(r.proyectoId)
  );
}

function fallo(codigo: CodigoErrorImportacion, mensaje: string): ResultadoImportacion {
  return { ok: false, error: { codigo, mensaje } };
}

/** Arma la exportación desde una vista local del navegador: filtra solo claves
 *  autorizadas del área local y ordena proyectos sin duplicados.
 *  `generadoEn` es inyectable para tests; por defecto la hora actual (ISO). */
export function exportar(
  vista: VistaLocal,
  generadoEn: string = new Date().toISOString(),
): ExportacionLocal {
  const claves: Record<string, string> = {};
  for (const e of vista.entradas) {
    if (e.area !== 'localStorage') continue;
    if (!esClaveAutorizada(e.clave)) continue;
    claves[e.clave] = e.valor;
  }
  const vistos = new Set<string>();
  const proyectos: ProyectoRef[] = [];
  for (const p of vista.proyectos) {
    const k = `${p.modulo}:${p.proyectoId}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    proyectos.push({ modulo: p.modulo, proyectoId: p.proyectoId });
  }
  // IDB recuperable: solo registros de ESTA cuenta con proyecto UUID; los binarios (PDFs)
  // y el respaldo legado sin alcance quedan inventariados, no exportados.
  const idb: EntradaIdb[] = [];
  for (const e of vista.idb ?? []) {
    const scope = alcanceIdb(e.clave);
    if (!scope || scope.userId !== vista.userId) continue;
    // Misma validación que al importar: nunca se exporta un registro inválido.
    if (!esSnapshotValido(e.clave, e.valor)) continue;
    idb.push({ clave: e.clave, valor: e.valor });
  }
  return {
    version: VERSION_FORMATO,
    origen: vista.origen,
    generadoEn,
    userId: vista.userId,
    proyectos,
    claves,
    idb,
  };
}

/** Valida una exportación no confiable y calcula el estado final del destino SIN
 *  tocar almacenamiento. No sobrescribe datos de otra cuenta: si el destino ya
 *  tiene claves y su userId no coincide, devuelve error 'conflicto-usuario'.
 *  Aplicar dos veces la misma exportación no duplica (fusión por clave y proyecto). */
export function importarValido(exportacion: unknown, destino: VistaDestino): ResultadoImportacion {
  if (!exportacion || typeof exportacion !== 'object') {
    return fallo('contenido-invalido', 'La exportación no es un objeto.');
  }
  const exp = exportacion as Record<string, unknown>;
  if (exp.version !== VERSION_FORMATO) {
    return fallo(
      'version-invalida',
      `Versión no soportada: ${JSON.stringify(exp.version)} (esperada ${VERSION_FORMATO}).`,
    );
  }
  if (typeof exp.userId !== 'string' || exp.userId.trim() === '') {
    return fallo('contenido-invalido', 'La exportación no trae identidad (userId).');
  }
  if (typeof exp.origen !== 'string' || exp.origen.trim() === '') {
    return fallo('contenido-invalido', 'La exportación no trae origen.');
  }
  if (typeof exp.generadoEn !== 'string' || !Number.isFinite(Date.parse(exp.generadoEn))) {
    return fallo('contenido-invalido', 'La marca de tiempo de la exportación no es válida.');
  }
  if (!Array.isArray(exp.proyectos) || !exp.proyectos.every(esProyectoValido)) {
    return fallo('proyecto-invalido', 'Un proyecto no trae módulo válido ni UUID.');
  }
  if (!exp.claves || typeof exp.claves !== 'object' || Array.isArray(exp.claves)) {
    return fallo('contenido-invalido', 'Las claves no son un objeto de texto.');
  }
  const clavesExp = exp.claves as Record<string, unknown>;
  for (const [clave, valor] of Object.entries(clavesExp)) {
    if (typeof valor !== 'string' || !esClaveAutorizada(clave)) {
      return fallo('contenido-invalido', `Clave no autorizada en la exportación: ${clave}.`);
    }
  }
  const idbExp: EntradaIdb[] = [];
  if (exp.idb !== undefined) {
    if (!Array.isArray(exp.idb)) return fallo('contenido-invalido', 'idb no es una lista.');
    for (const raw of exp.idb) {
      if (!raw || typeof raw !== 'object') {
        return fallo('contenido-invalido', 'Registro de IDB inválido.');
      }
      const e = raw as Record<string, unknown>;
      if (typeof e.clave !== 'string' || typeof e.valor !== 'string') {
        return fallo('contenido-invalido', 'Registro de IDB sin clave o valor de texto.');
      }
      const scope = alcanceIdb(e.clave);
      if (!scope) return fallo('contenido-invalido', `Clave de IDB inválida: ${e.clave}.`);
      if (scope.userId !== exp.userId) {
        return fallo('identidad-distinta', 'Un registro de IDB pertenece a otra cuenta.');
      }
      if (!esSnapshotValido(e.clave, e.valor)) {
        return fallo('contenido-invalido', `Registro de IDB con contenido inválido: ${e.clave}.`);
      }
      idbExp.push({ clave: e.clave, valor: e.valor });
    }
  }
  if (exp.userId !== destino.userId) {
    const hayDatos = Object.keys(destino.claves).length > 0 || (destino.idb?.length ?? 0) > 0;
    return hayDatos
      ? fallo('conflicto-usuario', 'El destino ya tiene datos de otra cuenta; no se sobrescribe.')
      : fallo('identidad-distinta', 'La exportación es de otra cuenta y el destino está vacío.');
  }
  // Fusión sin pisar: si el destino ya tiene OTRO valor para la clave, se reporta conflicto
  // y se conserva el del destino (nunca se sobrescribe un borrador más reciente).
  const clavesFinales: Record<string, string> = { ...destino.claves };
  const conflictos: string[] = [];
  const faltan: string[] = [];
  const clavesAplicadas: string[] = [];
  for (const [clave, valor] of Object.entries(clavesExp)) {
    const previo = clavesFinales[clave];
    if (previo !== undefined && previo !== valor) {
      conflictos.push(clave);
      continue;
    }
    clavesAplicadas.push(clave);
    if (previo === undefined) faltan.push(clave);
    clavesFinales[clave] = valor as string;
  }
  const idbDestino = new Map((destino.idb ?? []).map((e) => [e.clave, e.valor]));
  const idbAplicables: EntradaIdb[] = [];
  for (const e of idbExp) {
    const previo = idbDestino.get(e.clave);
    if (previo !== undefined && previo !== e.valor) {
      conflictos.push(`idb:${e.clave}`);
      continue;
    }
    if (previo === undefined) idbAplicables.push(e);
    idbDestino.set(e.clave, e.valor);
  }
  const idbFinales = [...idbDestino].map(([clave, valor]) => ({ clave, valor }));
  const proyectos: ProyectoRef[] = [];
  const vistos = new Set<string>();
  for (const p of exp.proyectos as ProyectoRef[]) {
    const k = `${p.modulo}:${p.proyectoId}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    proyectos.push({ modulo: p.modulo, proyectoId: p.proyectoId });
  }
  return {
    ok: true,
    clavesAplicadas,
    proyectos,
    clavesFinales,
    conflictos,
    idbAplicables,
    idbFinales,
    faltan,
  };
}
