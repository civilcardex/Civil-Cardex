/** Prepara el cambio de una pieza intermedia para conservar su posición en el ramal. Ej: sustituir una válvula deja las puntas en su sitio. */

/** Campo del extremo del ramal donde vive el accesorio: inicio o fin del trazo. Ej: clic en la punta inicial -> 'accesorioInicio'. */
export type MidAccCampoExtremo = 'accesorioInicio' | 'accesorioFin';

/** Ramal mínimo para resolver el objetivo: puntos, accesorios intermedios y de extremo. Ej: un accMed a 5 px del clic se edita, no se duplica. */
export interface MidAccElementoLike {
  pts?: number[][];
  accMed?: Record<string, string>;
  accesorioInicio?: string;
  accesorioFin?: string;
}

/** Punto del clic sobre el cuerpo del ramal (segmento y coordenadas). Ej: segmentIdx 1 en la segunda mitad del trazo. */
export interface MidAccHitLike {
  segmentIdx: number;
  x: number;
  y: number;
}

/** Objetivo resuelto desde el snapshot del menú: extremo, vértice existente o cuerpo libre. Ej: clic a 3 px de la punta inicio → campoExtremo 'accesorioInicio'. */
export interface ObjetivoMidAcc {
  clicEnExtremo: boolean;
  existingKey: string | null;
  enInicio: boolean;
  enFin: boolean;
  campoExtremo: MidAccCampoExtremo | null;
  valExistente: string;
  currentVal: string;
}

/** Resuelve a qué punta o vértice pertenece el clic (umbrales 0,5 px y 12 px). Ej: 'rociadorNF#3' en el vértice muestra currentVal 'rociador'. */
export function resolverObjetivoMidAcc({
  element,
  hit,
}: {
  element: MidAccElementoLike;
  hit: MidAccHitLike;
}): ObjetivoMidAcc {
  const clicEnExtremo =
    element.pts && element.pts.length >= 2
      ? [element.pts[0], element.pts[element.pts.length - 1]].some(
          (pt) => Math.hypot(pt[0] - hit.x, pt[1] - hit.y) < 0.5,
        )
      : false;
  const accMed = element.accMed || {};
  let existingKey: string | null = null;
  for (const k of Object.keys(accMed)) {
    const m = k.match(/^accMed(\d+)$/);
    if (!m) continue;
    const pt = element.pts?.[parseInt(m[1], 10)];
    if (pt && Math.hypot(pt[0] - hit.x, pt[1] - hit.y) < 12) {
      existingKey = k;
      break;
    }
  }
  const pts = element.pts || [];
  const enInicio =
    !existingKey && pts.length >= 2 && Math.hypot(pts[0][0] - hit.x, pts[0][1] - hit.y) < 12;
  const enFin =
    !existingKey && !enInicio && pts.length >= 2
      ? Math.hypot(pts[pts.length - 1][0] - hit.x, pts[pts.length - 1][1] - hit.y) < 12
      : false;
  const campoExtremo: MidAccCampoExtremo | null = enInicio
    ? 'accesorioInicio'
    : enFin
      ? 'accesorioFin'
      : null;
  const valExtremo = campoExtremo ? element[campoExtremo] || '' : '';
  const valExistente = existingKey ? (accMed[existingKey] ?? '') : valExtremo;
  const currentVal = valExistente ? (valExistente.split('#')[0].replace(/NF$/, '') ?? '') : '';
  return { clicEnExtremo, existingKey, enInicio, enFin, campoExtremo, valExistente, currentVal };
}

const CODOS_SUBE_BAJA_MID = new Set(['codoSube', 'codoBaja', 'codo90rmSube', 'codo90rmBaja']);
const TEE_LADO_LINKED = new Set(['teeTapon', 'teeLlaveTerminal']);

/** Decisión de polaridad del codo en el CUERPO (defensiva: ese selector no ofrece sube/baja). Ej: codo sube en el cuerpo sin tee de ventilación se rechaza. */
export function resolverPolaridadCuerpoMidAcc({
  accId,
  isVentTee,
  polarityOk,
}: {
  accId: string;
  isVentTee: boolean;
  polarityOk: boolean;
}): { ok: true } | { ok: false; titulo: string; mensaje: string } {
  if (!CODOS_SUBE_BAJA_MID.has(accId)) return { ok: true };
  if (!isVentTee && !polarityOk) {
    const isSube = accId === 'codoSube' || accId === 'codo90rmSube';
    return {
      ok: false,
      titulo: 'Polaridad de codo incorrecta',
      mensaje: isSube
        ? 'El codo 90° sube solo puede entregar flujo: colócalo en un extremo hacia donde fluye el ramal, no en el cuerpo.'
        : 'El codo 90° baja solo puede recibir flujo: colócalo en un extremo desde donde fluye el ramal, no en el cuerpo.',
    };
  }
  return { ok: true };
}

/** Ajuste del conteo teeLado al cambiar de pieza: resta la saliente y suma la entrante por separado. Ej: teeTapon → tee deja resta true y suma false. */
export interface TeeDeltaMidAcc {
  cambio: boolean;
  restaTeeLado: boolean;
  sumaTeeLado: boolean;
}

/** Preparación discriminada del cambio intermedio lista para escribir sobre el ramal vivo. Ej: insertar desplaza los accMed posteriores un índice. */
export type PreparacionMidAcc =
  | { kind: 'extremo'; updates: Record<string, string>; teeDelta: TeeDeltaMidAcc }
  | { kind: 'existente'; accMed: Record<string, string>; teeDelta: TeeDeltaMidAcc }
  | { kind: 'insertar'; pts: number[][]; accMed: Record<string, string>; teeDelta: TeeDeltaMidAcc }
  | { kind: 'sin-cambio'; teeDelta: TeeDeltaMidAcc };

/** Ramal vivo mínimo para preparar la escritura (puntos y accesorios intermedios). Ej: fresh con accMed2 inserta en accMed3 al partir el segmento 2. */
export interface MidAccFreshLike {
  pts: number[][];
  accMed?: Record<string, string>;
}

/** Prepara extremo, vértice existente o inserción conservando la posición en el ramal. Ej: quitar ('') un vértice existente borra su clave accMed. */
export function prepararCambioMidAcc({
  fresh,
  hit,
  accId,
  accEscrito,
  existingKey,
  campoExtremo,
  currentVal,
}: {
  fresh: MidAccFreshLike;
  hit: MidAccHitLike;
  accId: string;
  accEscrito: string;
  existingKey: string | null;
  campoExtremo: MidAccCampoExtremo | null;
  currentVal: string;
}): PreparacionMidAcc {
  const cambio = currentVal !== accId;
  const teeDelta: TeeDeltaMidAcc = {
    cambio,
    restaTeeLado: cambio && TEE_LADO_LINKED.has(currentVal),
    sumaTeeLado: cambio && TEE_LADO_LINKED.has(accId),
  };
  if (campoExtremo) {
    return { kind: 'extremo', updates: { [campoExtremo]: accEscrito }, teeDelta };
  }
  if (existingKey) {
    const accMed: Record<string, string> = { ...(fresh.accMed || {}) };
    if (accId) {
      accMed[existingKey] = accEscrito;
    } else {
      delete accMed[existingKey];
    }
    return { kind: 'existente', accMed, teeDelta };
  }
  if (accId) {
    const newIdx = hit.segmentIdx + 1;
    const pts = fresh.pts.map((p: number[]) => [...p]);
    const enVertice = pts[newIdx];
    /* Clic justo sobre un vértice existente sin accesorio (p. ej. el que quedó al borrarlo):
     * se ancla ahí en vez de insertar un punto duplicado de longitud cero. */
    if (enVertice && Math.hypot(enVertice[0] - hit.x, enVertice[1] - hit.y) < 1e-6) {
      return {
        kind: 'existente',
        accMed: { ...(fresh.accMed || {}), [`accMed${newIdx}`]: accEscrito },
        teeDelta,
      };
    }
    pts.splice(newIdx, 0, [hit.x, hit.y]);
    const accMed: Record<string, string> = {};
    for (const [k, v] of Object.entries(fresh.accMed || {})) {
      const m = k.match(/^accMed(\d+)$/);
      if (!m) continue;
      const idx = parseInt(m[1], 10);
      accMed[`accMed${idx >= newIdx ? idx + 1 : idx}`] = v as string;
    }
    accMed[`accMed${newIdx}`] = accEscrito;
    return { kind: 'insertar', pts, accMed, teeDelta };
  }
  return { kind: 'sin-cambio', teeDelta };
}
