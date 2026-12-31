// Elegibilidad de la fusión por extremo (merge): decide SOLO con la geometría original
// si el trazo entrante puede continuar a un ramal existente y por qué punta. No muta
// nada: la aplicación (cambio del superviviente, accesorios, chequeo angular y
// restauración) sigue en finishRamalMergeExtreme.ts.
import type { PlanoRamal } from './PlanoState.ts';
import { sameNetGroup } from './drawingAngles.ts';
import { anclaTeeEnTronco, primerCruceEstricto } from './intersectionTrim.ts';
import { cercaExtremoRci } from './rciEndJunction.ts';

/** Tolerancia fina de coincidencia exacta entre puntas (px de plano). Ej: 0,5. */
const TOL = 0.5;

/** Las cuatro combinaciones punta entrante × punta anfitriona. Ej: 'nEnd-eStart'
 *  = el trazo llega por su fin (nEnd) al inicio (eStart) del ramal existente. */
export type ModoUnionExtremo = 'nStart-eStart' | 'nStart-eEnd' | 'nEnd-eStart' | 'nEnd-eEnd';

/** Un empalme admisible ya elegido: ramal superviviente, orientación, si la punta destino
 *  está libre y a qué distancia quedaron las puntas (px de plano).
 *  Ej: host RRCI9 por 'nEnd-eEnd' a distancia 0 px en la llegada rci (Red Contra Incendio) exacta. */
export interface CandidatoUnionExtremo {
  ramalAnfitrion: PlanoRamal;
  modo: ModoUnionExtremo;
  destinoLibre: boolean;
  distancia: number;
  puntaEntrante: number[];
  puntaAnfitrion: number[];
}

/** Datos de lectura para evaluar la fusión: geometría y bajantes tal como están,
 *  sin el motor. Ej: ptsEntrantes [[100,0],[140,0]] en red san (Sanitaria), zoom 1, piso '1'. */
export interface ElegibilidadUnionExtremoEntrada {
  ramales: readonly PlanoRamal[];
  bajantes: readonly { id: string; code?: string; x: number; y: number }[];
  ptsEntrantes: number[][];
  redEntrante: string;
  tipoEntrante: string;
  totalLEntrante: number;
  /** Al editar, solo esta punta puede unirse y el destino debe estar libre. */
  extremoEditado?: 'inicio' | 'fin';
  zoom: number;
  piso: string;
  /** ¿La punta cae sobre un bajante/montante/gabinete? Si se omite, se usa el radio fijo TOL.
   *  El motor real pasa `bajanteEnPunto` para cubrir el área visible del glifo. */
  enBajante?: (p: number[]) => boolean;
}

/** Resultado de la evaluación: el candidato elegido (null = no fusionar y crear el
 *  ramal normal), si la red es rci (Red Contra Incendio) y la tolerancia final usada.
 *  Ej: candidato null con esRci true cuando una punta cae sobre un bajante. */
export interface ElegibilidadUnionExtremoResultado {
  candidato: CandidatoUnionExtremo | null;
  esRci: boolean;
  tolFin: number;
  puedeAjustarInicio: boolean;
  puedeAjustarFin: boolean;
}

/** ¿El ramal está en el piso en curso (o sin piso declarado)? Ej: con piso '1', un
 *  ramal de piso '2' no cuenta para rci (Red Contra Incendio), pero uno sin piso sí. */
function esMismoPiso(r: PlanoRamal, piso: string): boolean {
  return !piso || !r.piso || r.piso === piso;
}

/** ¿La punta entrante termina sobre un cuerpo ajeno (llegada en tee) y no en un extremo libre?
 *  Bloquea solo el ajuste a un extremo cercano, no un empalme exacto entre puntas.
 *  Ej: cuerpo cruzado a >tolFin px de sus extremos y cruce a ≤tolFin px de la punta → true. */
export function terminaEnCuerpo(entrada: {
  punta: number[];
  anterior: number[];
  ramales: readonly PlanoRamal[];
  piso: string;
  tolFin: number;
}): boolean {
  const { punta, anterior, ramales, piso, tolFin } = entrada;
  if (
    ramales.some(
      (r) =>
        r.net === 'rci' &&
        esMismoPiso(r, piso) &&
        r.pts?.length >= 2 &&
        !cercaExtremoRci(punta, r) &&
        !!anclaTeeEnTronco(r, punta),
    )
  )
    return true;
  const cruce = primerCruceEstricto([anterior, punta], [...ramales], 'rci', { piso });
  const cruzado = ramales.find((r) => r.id === cruce?.ramalId);
  if (!cruce || !cruzado) return false;
  /* Un lateral que el trazo cruza camino a la punta NO bloquea: su punta queda a
   * ≤TOL_FIN del cruce (el trazo pasa junto a su extremo, o lo sobrepasa unos px
   * dibujando). Bloquea solo cruzar un CUERPO ajeno lejos de sus extremos — la
   * llegada en tee de verdad (orig. usuario 2026-12-10: vertical largo que pasa
   * por extremos de otros ramales y termina en otro extremo no fusionaba). */
  const dExtremoCruzado = Math.min(
    Math.hypot(cruce.punto[0] - cruzado.pts[0][0], cruce.punto[1] - cruzado.pts[0][1]),
    Math.hypot(cruce.punto[0] - cruzado.pts.at(-1)![0], cruce.punto[1] - cruzado.pts.at(-1)![1]),
  );
  /* Y el cruce debe estar JUNTO a la punta (llegada en tee): un lateral cruzado a
   * mitad del trazo largo no bloquea aunque su punta sobrepase la línea por más
   * que TOL_FIN (ped. usuario 2026-12-10: vertical que pasa varios extremos y
   * termina en otro extremo no fusionaba). */
  const dCruceAPunta = Math.hypot(cruce.punto[0] - punta[0], cruce.punto[1] - punta[1]);
  return dExtremoCruzado > tolFin && dCruceAPunta <= tolFin;
}

/** ¿La punta está libre (ningún otro ramal la toca o atraviesa)? Para tributarios solo se
 *  fusiona por la punta libre; coincidir con el padre (la tee) sería un segundo tributario.
 *  Ej: punta [100,0] compartida por RS1 y RS2 → false; punta [0,0] de RS1 → true. */
export function esPuntaLibre(entrada: {
  ramales: readonly PlanoRamal[];
  ramal: PlanoRamal;
  punta: number[];
  esRci: boolean;
  piso: string;
}): boolean {
  const { ramales, ramal: ex, punta: ep, esRci, piso } = entrada;
  for (const o of ramales) {
    if (o.id === ex.id || !o.pts || o.pts.length < 2) continue;
    if (!sameNetGroup(o.net, ex.net) || (esRci && !esMismoPiso(o, piso))) continue;
    if (o.pts.some((p) => Math.hypot(p[0] - ep[0], p[1] - ep[1]) < TOL)) return false;
    for (let i = 0; i < o.pts.length - 1; i++) {
      const [ax, ay] = o.pts[i];
      const [bx, by] = o.pts[i + 1];
      const dx = bx - ax,
        dy = by - ay;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 0.0001) continue;
      const t = ((ep[0] - ax) * dx + (ep[1] - ay) * dy) / lenSq;
      if (t < 0.02 || t > 0.98) continue;
      if (Math.hypot(ep[0] - (ax + t * dx), ep[1] - (ay + t * dy)) < TOL) return false;
    }
  }
  return true;
}

/** ¿Un cuerpo ajeno atraviesa la punta destino por su interior? Un extremo coincidente no
 *  bloquea (ya llega al punto fusionado); un cuerpo que pasa sí, fusionar robaría la tee.
 *  Ej: RS2 [[100,-50],[100,50]] sobre la punta [100,0] de RS1 → true; RS2 que solo llega ahí → false. */
export function cuerpoAtraviesaPunta(entrada: {
  ramales: readonly PlanoRamal[];
  ramalDestino: PlanoRamal;
  punta: number[];
  esRci: boolean;
  piso: string;
}): boolean {
  const { ramales, ramalDestino: ex, punta: ep, esRci, piso } = entrada;
  for (const o of ramales) {
    if (o.id === ex.id || !o.pts || o.pts.length < 2) continue;
    if (!sameNetGroup(o.net, ex.net) || (esRci && !esMismoPiso(o, piso))) continue;
    for (let i = 0; i < o.pts.length - 1; i++) {
      const [ax, ay] = o.pts[i];
      const [bx, by] = o.pts[i + 1];
      const dx = bx - ax,
        dy = by - ay;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 0.0001) continue;
      const t = ((ep[0] - ax) * dx + (ep[1] - ay) * dy) / lenSq;
      if (t < 0.02 || t > 0.98) continue;
      if (Math.hypot(ep[0] - (ax + t * dx), ep[1] - (ay + t * dy)) < TOL) return true;
    }
  }
  return false;
}

/** Evalúa sin mutar si el trazo entrante puede prolongar un ramal existente y por qué punta.
 *  En rci (Red Contra Incendio) gana el extremo libre más cercano; en el resto, el primer admisible.
 *  Ej: entrante [[100,0],[140,0]] contra RS1 [[0,0],[100,0]] → RS1 'nStart-eEnd' a distancia 0 px. */
export function evaluarElegibilidadUnionExtremo(
  entrada: ElegibilidadUnionExtremoEntrada,
): ElegibilidadUnionExtremoResultado {
  const { ramales, bajantes, ptsEntrantes: incomingPts, redEntrante, tipoEntrante, piso } = entrada;
  /* Coincidencia de extremos al fusionar: en rci se usa el umbral de snap al arrancar
   * (30/zoom, el mismo con el que AF continúa al clicar un extremo) — el trazo real
   * llega a unos px de la punta y con 0,5 px no fusionaba, nacia ramal separado y
   * torcido (orig. usuario). El punto de unión queda exacto en el extremo del anfitrión
   * porque el punto cercano del entrante se descarta al empalmar. */
  const zoomFin = entrada.zoom && entrada.zoom > 0 ? entrada.zoom : 1;
  const esRci = redEntrante === 'rci';
  /* Tolerancia de coincidencia de extremos: 30 px de PANTALLA (30/zoom de plano) con
   * piso en METROS (0,30 m de la escala del trazo entrante): a zoom alto el umbral en
   * px de plano se estrechaba y un overshoot corto al pasar la punta no fusionaba
   * (orig. usuario 2026-12-10, vertical largo a zoom alto). */
  const pxPorMInc =
    entrada.totalLEntrante && entrada.totalLEntrante > 0
      ? incomingPts.reduce(
          (s, p, i) =>
            i === 0
              ? 0
              : s + Math.hypot(p[0] - incomingPts[i - 1][0], p[1] - incomingPts[i - 1][1]),
          0,
        ) / entrada.totalLEntrante
      : 0;
  const tolFin = esRci ? Math.max(TOL, 30 / zoomFin, 0.3 * pxPorMInc) : TOL;
  const sinCandidato = (
    puedeAjustarInicio = false,
    puedeAjustarFin = false,
  ): ElegibilidadUnionExtremoResultado => ({
    candidato: null,
    esRci,
    tolFin,
    puedeAjustarInicio,
    puedeAjustarFin,
  });
  if (incomingPts.length < 2) return sinCandidato();
  const isBajanteCode = (v: string) => bajantes.some((b) => (b.code || b.id) === v);
  // Un punto que coincide con la posición de un bajante NO es una continuación entre ramales:
  // dos ramales que terminan en el mismo bajante son laterales separados (Y doble), no un
  // ramal extendido. Si el extremo coincidente cae sobre un bajante, se omite el merge.
  const onBajantePos = (p: number[]) =>
    entrada.enBajante
      ? entrada.enBajante(p)
      : bajantes.some((b) => Math.hypot(b.x - p[0], b.y - p[1]) < TOL);
  const nStart = incomingPts[0];
  const nEnd = incomingPts[incomingPts.length - 1];
  if (onBajantePos(nStart) || onBajantePos(nEnd)) return sinCandidato();
  const puedeAjustarInicio =
    !esRci || !terminaEnCuerpo({ punta: nStart, anterior: incomingPts[1], ramales, piso, tolFin });
  const puedeAjustarFin =
    !esRci ||
    !terminaEnCuerpo({
      punta: nEnd,
      anterior: incomingPts[incomingPts.length - 2],
      ramales,
      piso,
      tolFin,
    });
  const puntaEditada =
    entrada.extremoEditado === 'inicio' ? nStart : entrada.extremoEditado === 'fin' ? nEnd : null;
  let candidato: CandidatoUnionExtremo | null = null;
  for (const ex of ramales) {
    if (ex.net !== redEntrante || (esRci && !esMismoPiso(ex, piso))) continue;
    if (!ex.pts || ex.pts.length < 2) continue;
    // Ramales y tributarios se extienden por llegada a extremo (mismo tipo). La
    // extensión de un tributario mergea en el mismo (la punta libre se vuelve
    // vértice interior → el codo 45°/90° se dibuja solo); si el punto es la tee
    // con el padre, NO se mergea (sería un segundo tributario uniéndose al tronco).
    if (ex.tipo !== tipoEntrante) continue;
    const eStart = ex.pts[0];
    const eEnd = ex.pts[ex.pts.length - 1];
    const trib = ex.tipo === 'tributario';
    /* rci: la punta destino ocupada por otro EXTREMO coincidente no bloquea (ese ramal
     * llega al punto ya fusionado: RRCI4+spine quedan uno solo y ROC-26 llega ahí,
     * ped. usuario 2026-12-10). Sí bloquea un CUERPO que atraviesa la punta por su
     * interior (tee sobre cuerpo continua: fusionar ahí robaría la unión). */
    const ok = (exEp: number[], exRef: string | null | undefined) =>
      !(exRef && isBajanteCode(exRef)) &&
      !(trib && !esPuntaLibre({ ramales, ramal: ex, punta: exEp, esRci, piso })) &&
      !(esRci && cuerpoAtraviesaPunta({ ramales, ramalDestino: ex, punta: exEp, esRci, piso }));
    // En RCI gana el extremo libre más cercano. Tocar o atravesar el cuerpo de un ramal
    // impide el ajuste de esa punta a otro extremo cercano, pero conserva un empalme exacto.
    for (const [nuevo, existente, ref, modo, puedeAjustar] of [
      [nStart, eStart, ex.ini, 'nStart-eStart', puedeAjustarInicio],
      [nStart, eEnd, ex.fin, 'nStart-eEnd', puedeAjustarInicio],
      [nEnd, eStart, ex.ini, 'nEnd-eStart', puedeAjustarFin],
      [nEnd, eEnd, ex.fin, 'nEnd-eEnd', puedeAjustarFin],
    ] as const) {
      if (puntaEditada && nuevo !== puntaEditada) continue;
      const distancia = Math.hypot(nuevo[0] - existente[0], nuevo[1] - existente[1]);
      if (distancia >= tolFin || (!puedeAjustar && distancia >= TOL)) continue;
      if (candidato?.destinoLibre && distancia >= candidato.distancia) continue;
      if (!ok(existente, ref)) continue;
      const destinoLibre = esPuntaLibre({ ramales, ramal: ex, punta: existente, esRci, piso });
      if (puntaEditada && !destinoLibre) {
        if (distancia < TOL) return sinCandidato(puedeAjustarInicio, puedeAjustarFin);
        continue;
      }
      // Si el trazo nace en una tee y termina en una punta libre, el codo va en la libre.
      if (
        candidato &&
        !destinoLibre &&
        (candidato.destinoLibre || distancia >= candidato.distancia)
      )
        continue;
      candidato = {
        ramalAnfitrion: ex,
        modo,
        destinoLibre,
        distancia,
        puntaEntrante: nuevo,
        puntaAnfitrion: existente,
      };
      if (!esRci) break;
    }
    if (candidato && (!esRci || (candidato.destinoLibre && candidato.distancia === 0))) break;
  }
  return { candidato, esRci, tolFin, puedeAjustarInicio, puedeAjustarFin };
}
