import { sameNetGroup, ANGLE_EPS } from './drawingAngles.ts';
import { pointToSegmentDist } from './HitTester.ts';
import type { IPlanoEngineCore } from './PlanoState.ts';

// Detecta un codo formado donde el extremo de ESTE ramal se encuentra con el extremo de OTRO
// ramal en (aproximadamente) el mismo punto — a diferencia del chequeo de vértice interno
// (puntos consecutivos del MISMO ramal), esto cubre dos ramales dibujados por separado que se
// unen extremo con extremo, o un arrastre que alinea el extremo de un ramal con el de otro.
/** Dos tuberías dibujadas por separado se tocan punta con punta: calcula a qué ángulo quedan (45° o
 * 90°, ±0,5°) y con qué ramal, para disparar el modal de accesorio. Ej: RAF1 termina a 90° sobre
 * el extremo de RAF2 → 90° y el id de RAF2; sin contacto cercano, null. */
function detectJunctionAccesorio(
  engine: IPlanoEngineCore,
  ramalId: string,
  epIdx: number,
): { angleDeg: number; otherRamalId: string } | null {
  const r = engine.ramales.find((x) => x.id === ramalId);
  if (!r || !r.pts || r.pts.length < 2) return null;
  const ep = r.pts[epIdx];
  const otherIdxInR = epIdx === 0 ? 1 : r.pts.length - 2;
  const awayRx = r.pts[otherIdxInR][0] - ep[0],
    awayRy = r.pts[otherIdxInR][1] - ep[1];
  const lenR = Math.hypot(awayRx, awayRy);
  if (lenR < 0.001) return null;

  const TOL = 0.5;
  for (const r2 of engine.ramales) {
    if (r2.id === r.id || !sameNetGroup(r2.net, r.net)) continue;
    if (!r2.pts || r2.pts.length < 2) continue;
    for (const j of [0, r2.pts.length - 1]) {
      const p2 = r2.pts[j];
      if (Math.hypot(p2[0] - ep[0], p2[1] - ep[1]) >= TOL) continue;
      const otherIdxInR2 = j === 0 ? 1 : r2.pts.length - 2;
      const awayR2x = r2.pts[otherIdxInR2][0] - p2[0],
        awayR2y = r2.pts[otherIdxInR2][1] - p2[1];
      const lenR2 = Math.hypot(awayR2x, awayR2y);
      if (lenR2 < 0.001) continue;
      const dot = (awayRx * awayR2x + awayRy * awayR2y) / (lenR * lenR2);
      const rawAngle = (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
      const turnAngle = 180 - rawAngle;
      if (Math.abs(turnAngle - 45) <= ANGLE_EPS || Math.abs(turnAngle - 90) <= ANGLE_EPS) {
        const snapped = Math.abs(turnAngle - 45) < Math.abs(turnAngle - 90) ? 45 : 90;
        return { angleDeg: snapped, otherRamalId: r2.id };
      }
    }
  }
  return null;
}

/** Una unión que todavía necesita que el usuario diga qué accesorio lleva (tee, codo o yee), con
 *  el punto exacto donde pasó y si quedó en T.
 *  Ej: al terminar RAF1 sobre el cuerpo de RAF2, salta el modal con estos datos. */
export interface AccesorioTrigger {
  ramalId: string;
  angleDeg: number;
  junctionIndex: number;
  point: number[];
  net: string;
  isTee: boolean;
}

// Fuente única de verdad para "¿este ramal necesita el modal de selección de accesorio ahora
// mismo?" — se usa tanto justo después de dibujar un ramal como al terminar un arrastre, porque
// una unión puede crearse de cualquiera de las dos formas (dos ramales unidos al dibujar, o
// arrastrando uno hasta otro). Se salta una unión que ya tiene accesorio/aparato resuelto para
// no molestar en cada arrastre posterior una vez que el usuario ya respondió.
/** Busca una unión de este ramal que aún necesita elegir accesorio (tee/codo/yee) y devuelve sus
 * datos, o null si ya está resuelta, para no preguntar en cada arrastre. Ej: soltar RAF1 sobre
 * el cuerpo de RAF2 sin accesorio asignado → devuelve el punto de unión con isTee=true. */
export function detectAccesorioTrigger(
  engine: IPlanoEngineCore,
  ramalId: string,
): AccesorioTrigger | null {
  const r = engine.ramales.find((x) => x.id === ramalId);
  if (!r || !r.pts || r.pts.length < 2) return null;

  const lastIdx = r.pts.length - 1;
  const endpointResolved = (idx: number) =>
    idx === 0 ? !!(r.accesorioInicio || r.aparatoInicio) : !!(r.accesorioFin || r.aparatoFin);

  for (const epIdx of [0, lastIdx]) {
    if (endpointResolved(epIdx)) continue;
    const ep = r.pts[epIdx];
    const tee = isTeeAtEndpoint(ep, engine, r.id, r.net);
    if (tee.isTee && tee.throughRamalId) {
      const TOL = 0.5;
      // N6: si el punto ya tiene un codo (Q90) y ahora se forma una T (3 brazos), eliminar
      // ÚNICAMENTE el codo para dejar paso a la T — no bloquear el modal de T.
      // Se detecta por id que contiene 'codo' (cubre todos los codos de cualquier red).
      for (const rr of engine.ramales) {
        if (!sameNetGroup(rr.net, r.net) || !rr.pts) continue;
        const isCodo = (v: string | undefined) => !!v && v.toLowerCase().includes('codo');
        if (
          rr.accesorioInicio &&
          isCodo(rr.accesorioInicio) &&
          Math.hypot(rr.pts[0][0] - ep[0], rr.pts[0][1] - ep[1]) < TOL
        ) {
          rr.accesorioInicio = '';
        }
        const li = rr.pts.length - 1;
        if (
          rr.accesorioFin &&
          isCodo(rr.accesorioFin) &&
          Math.hypot(rr.pts[li][0] - ep[0], rr.pts[li][1] - ep[1]) < TOL
        ) {
          rr.accesorioFin = '';
        }
        if (rr.accMed) {
          for (const k of Object.keys(rr.accMed)) {
            const m = k.match(/^accMed(\d+)$/);
            if (!m) continue;
            const v = rr.accMed[k];
            if (!v || !isCodo(v)) continue;
            const p = rr.pts[parseInt(m[1], 10)];
            if (p && Math.hypot(p[0] - ep[0], p[1] - ep[1]) < TOL) delete rr.accMed[k];
          }
        }
      }
      // Tee ya resuelta: si CUALQUIER ramal en esta unión ya tiene accesorio TEE (no codo) colocado,
      // no volver a disparar el popup. Los codos ya fueron limpiados arriba, así que no bloquean.
      let alreadyResolved = false;
      for (const rr of engine.ramales) {
        if (!sameNetGroup(rr.net, r.net) || !rr.pts || rr.id === r.id) continue;
        const isCodo = (v: string) => v.toLowerCase().includes('codo');
        if (
          rr.accesorioInicio &&
          !isCodo(rr.accesorioInicio) &&
          Math.hypot(rr.pts[0][0] - ep[0], rr.pts[0][1] - ep[1]) < TOL
        ) {
          alreadyResolved = true;
          break;
        }
        if (
          rr.accesorioFin &&
          !isCodo(rr.accesorioFin) &&
          Math.hypot(rr.pts[rr.pts.length - 1][0] - ep[0], rr.pts[rr.pts.length - 1][1] - ep[1]) <
            TOL
        ) {
          alreadyResolved = true;
          break;
        }
        if (rr.accMed) {
          for (const [k, v] of Object.entries(rr.accMed)) {
            const m = k.match(/^accMed(\d+)$/);
            if (!m || !v || isCodo(v)) continue;
            const p = rr.pts[parseInt(m[1], 10)];
            if (p && Math.hypot(p[0] - ep[0], p[1] - ep[1]) < TOL) {
              alreadyResolved = true;
              break;
            }
          }
          if (alreadyResolved) break;
        }
      }
      if (alreadyResolved) continue;
      return {
        ramalId: tee.throughRamalId,
        angleDeg: 90,
        junctionIndex: -1,
        point: ep,
        net: r.net,
        isTee: true,
      };
    }
  }

  const isGas = r.net === 'gas';
  for (const epIdx of [0, lastIdx]) {
    if (endpointResolved(epIdx)) continue;
    const ep = r.pts[epIdx];
    // Si algún OTRO ramal en este extremo ya lleva un accesorio, la unión está resuelta — no
    // abrir el modal otra vez solo porque aquí también exista un ángulo de codo.
    let epAlreadyResolved = false;
    {
      const TOL = 0.5;
      for (const rr of engine.ramales) {
        if (!sameNetGroup(rr.net, r.net) || !rr.pts || rr.id === r.id) continue;
        if (rr.accesorioInicio && Math.hypot(rr.pts[0][0] - ep[0], rr.pts[0][1] - ep[1]) < TOL) {
          epAlreadyResolved = true;
          break;
        }
        if (
          rr.accesorioFin &&
          Math.hypot(rr.pts[rr.pts.length - 1][0] - ep[0], rr.pts[rr.pts.length - 1][1] - ep[1]) <
            TOL
        ) {
          epAlreadyResolved = true;
          break;
        }
        if (rr.accMed) {
          for (const [k, v] of Object.entries(rr.accMed)) {
            const m = k.match(/^accMed(\d+)$/);
            if (!m || !v) continue;
            const p = rr.pts[parseInt(m[1], 10)];
            if (p && Math.hypot(p[0] - ep[0], p[1] - ep[1]) < TOL) {
              epAlreadyResolved = true;
              break;
            }
          }
          if (epAlreadyResolved) break;
        }
      }
    }
    if (epAlreadyResolved) continue;
    const junction = detectJunctionAccesorio(engine, r.id, epIdx);
    if (junction) {
      return {
        ramalId: junction.otherRamalId,
        angleDeg: junction.angleDeg,
        junctionIndex: -1,
        point: r.pts[epIdx],
        net: r.net,
        isTee: isGas ? true : false,
      };
    }
  }

  if (r.pts.length >= 3) {
    // Tributarios creados desde LÍNEA GUÍA (_sinAccMedInterior): sus dobleces son parte del
    // trazo dibujado por el usuario — sin glifos de accesorio interiores ni modales por ellos.
    if ((r as unknown as { _sinAccMedInterior?: boolean })._sinAccMedInterior) {
      return null;
    }
    for (let i = 1; i < lastIdx; i++) {
      // accMed es un mapa anidado con llaves 'accMed<i>' en PlanoRamal (PlanoState.ts:245) — la
      // lectura plana anterior r['accMed<i>'] nunca coincidía en silencio, así que los vértices
      // que ya tenían accesorio podían volver a disparar el modal. Leer la llave anidada.
      if (r.accMed?.[`accMed${i}`]) continue;
      const prev = r.pts[i - 1];
      const curr = r.pts[i];
      const next = r.pts[i + 1];
      const d1x = curr[0] - prev[0],
        d1y = curr[1] - prev[1];
      const d2x = next[0] - curr[0],
        d2y = next[1] - curr[1];
      const len1 = Math.hypot(d1x, d1y),
        len2 = Math.hypot(d2x, d2y);
      if (len1 < 0.001 || len2 < 0.001) continue;
      const dot = (d1x * d2x + d1y * d2y) / (len1 * len2);
      const cosVal = Math.max(-1, Math.min(1, dot));
      const angleDeg = (Math.acos(cosVal) * 180) / Math.PI;
      if (Math.abs(angleDeg - 45) <= ANGLE_EPS || Math.abs(angleDeg - 90) <= ANGLE_EPS) {
        const snapped = Math.abs(angleDeg - 45) < Math.abs(angleDeg - 90) ? 45 : 90;
        // 45° interior se resuelve solo (única opción). Para 90° en AC/AF/gas, mostrar modal
        // con las 3 variantes por radio (corto/medio/largo) en lugar de auto-asignar "medio".
        if (snapped === 90 && (r.net === 'ac' || r.net === 'af' || r.net === 'gas')) {
          return {
            ramalId: r.id,
            angleDeg: 90,
            junctionIndex: i,
            point: curr,
            net: r.net,
            isTee: false,
          };
        }
        if (!r.accMed) r.accMed = {};
        r.accMed[`accMed${i}`] =
          r.net === 'gas'
            ? 'codos_90_std'
            : snapped === 45
              ? 'codo45rc'
              : r.net === 'san' || r.net === 'll' || r.net === 'vent'
                ? 'codo90rc'
                : 'codo90rm';
        engine._markDirty();
        return null;
      }
    }
  }

  return null;
}

/** ¿Se puede poner aquí un codo de cambio de nivel (sube/baja)? En las uniones en T no: allí el
 *  accesorio es la propia tee y un codo de nivel no tendría sentido físico.
 *  Ej: donde se juntan tres tramos, la respuesta es false. */
export function codoNivelPermitidoEn(
  engine: IPlanoEngineCore,
  ramalId: string,
  point: number[],
): boolean {
  const r = engine.ramales.find((x) => x.id === ramalId);
  if (!r || !r.net) return true;
  const tee = isTeeAtEndpoint(point, engine, ramalId, r.net);
  return !tee.isTee;
}

// Devuelve a qué ramal EXISTENTE (no el recién dibujado/arrastrado, `currentRamalId`) debe
// asignarse la tee — el accesorio siempre pertenece al ramal que ya estaba, nunca al que se
// acaba de crear. Prefiere el ramal sobre cuyo CUERPO (mitad de segmento, no uno de sus propios
// extremos) cae el punto de la unión — ese es sin ambigüedad "el ramal al que se le hace la
// tee" — y si los tres segmentos se encuentran exactamente extremo con extremo (ningún cuerpo
// es el "pasante"), cae a cualquier otro ramal que comparta el punto.
/** ¿En este punto se juntan 3 o más tramos (una T, a <0,5 unidades de plano)? Devuelve también el
 * ramal pasante al que se asigna la tee, nunca el recién creado. Ej: extremo de RAF1 sobre el
 * cuerpo de RAF2 → isTee=true y throughRamalId=RAF2. */
function isTeeAtEndpoint(
  ep: number[],
  engine: IPlanoEngineCore,
  currentRamalId: string,
  net: string,
): { isTee: boolean; throughRamalId: string | null } {
  const TOL = 0.5;
  let segmentCount = 0;
  let throughRamalId: string | null = null;
  let anyOtherRamalId: string | null = null;
  for (const r of engine.ramales) {
    if (!sameNetGroup(r.net, net)) continue;
    if (!r.pts || r.pts.length < 2) continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const p1 = r.pts[i];
      const p2 = r.pts[i + 1];
      const dist = pointToSegmentDist(ep[0], ep[1], p1[0], p1[1], p2[0], p2[1]);
      if (dist < TOL) {
        const atP1 = Math.hypot(ep[0] - p1[0], ep[1] - p1[1]) < TOL;
        const atP2 = Math.hypot(ep[0] - p2[0], ep[1] - p2[1]) < TOL;
        if (atP1 || atP2) {
          segmentCount++;
          if (r.id !== currentRamalId) {
            // Preferir un ramal que NO fue creado automáticamente por una división (sin
            // mergesFrom) sobre el tramo posterior que sí lo fue — el accesorio debe ir en el
            // ramal existente real.
            if (
              !anyOtherRamalId ||
              (!r.mergesFrom && engine.ramales.find((x) => x.id === anyOtherRamalId)?.mergesFrom)
            ) {
              anyOtherRamalId = r.id;
            }
          }
        } else {
          segmentCount += 2;
          if (r.id !== currentRamalId) {
            // Misma regla que anyOtherRamalId: preferir un ramal que NO fue creado por una
            // división (sin mergesFrom) — el accesorio debe aterrizar en el ramal existente
            // real, no en el tramo posterior que creó la división.
            if (
              !throughRamalId ||
              (!r.mergesFrom && engine.ramales.find((x) => x.id === throughRamalId)?.mergesFrom)
            ) {
              throughRamalId = r.id;
            }
          }
        }
      }
    }
  }
  return { isTee: segmentCount >= 3, throughRamalId: throughRamalId ?? anyOtherRamalId };
}
