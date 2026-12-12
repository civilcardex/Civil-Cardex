/** Preparación geométrica del ramal que nace de una guía: análisis de contacto, roce (red rci (Red Contra Incendio)), recorte y orientación hacia el cruce. Ej: guía af que aterriza sobre el cuerpo de un tronco → puntos listos con el cruce al final y el ángulo del anfitrión. La confirmación, el aviso y la cancelación siguen en el menú. */
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoGuideLine, PlanoRamal } from '../../../lib/PlanoEngine/PlanoState.ts';
import { flipRamalFlow } from '../../../lib/PlanoEngine/PlanoEngineDrawing.ts';
import {
  anclaTeeEnTronco,
  candidatosTeeDibujo,
  recortarEnPrimerCruce,
} from '../../../lib/PlanoEngine/intersectionTrim.ts';
import { puntoEnCaja } from '../../../lib/PlanoEngine/junctionAutoSplit.ts';
import { ajustarExtremosRci } from '../../../lib/PlanoEngine/rciEndJunction.ts';
import {
  debeVoltearRamalDeGuia,
  findGuideCrossing,
  findGuideNearCrossing,
  getPadreHostAngles,
  resolveRamalEndsFromGuide,
} from './guideOps.ts';

/** Resultado de preparar la ruta de un ramal desde la guía (puntos en px del PLANO, cruce al final). Ej: sin cruce cercano devuelve los puntos de la guía tal cual, con `host`/`hostAng` en null/undefined. */
export interface RutaRamalDesdeGuia {
  /** Copia de los puntos (nunca las referencias vivas de la guía), ya recortada si hubo cruce previo. */
  pts: [number, number][];
  /** Ramal anfitrión tras el recorte (o el del cruce elegido si no hubo recorte). */
  host: PlanoRamal | undefined;
  /** Cruce estricto de la guía (null si solo hubo proximidad a ≤20/zoom px). */
  cruceEstricto: ReturnType<typeof findGuideCrossing>;
  /** Cruce efectivo: el estricto o, en su defecto, el de proximidad. */
  crossing: ReturnType<typeof findGuideCrossing>;
  /** Ángulo (rad) del anfitrión para validar la llegada: el del recorte si cortó, si no el del cruce. */
  hostAng: number | null;
  /** El recorte dejó el trazo demasiado corto: el menú avisa y conserva la guía (no consume nada). */
  recorteInvalido: boolean;
  /** Pertenencia a caja de la red efectiva, para clasificar uniones al confirmar (red rci). */
  dentroDeCaja: (p: number[]) => boolean;
}

/**
 * Prepara (sin mutar la guía viva ni los ramales) los puntos del ramal que se creará: omite los laterales rci que la guía misma hace de tronco, busca el cruce estricto o por proximidad, orienta el lado largo hacia el cruce, aplica el roce rci ANTES del recorte y recorta en el primer cruce intermedio.
 * Ej: guía que cruza dos troncos → queda cortada en el primero que encuentra el trazo orientado, con `host` de ese tronco.
 * @returns Ruta lista para el menú; si `recorteInvalido`, el menú avisa y no crea nada.
 */
export function prepararRutaRamalDesdeGuia(
  eng: PlanoEngine,
  liveGuide: PlanoGuideLine,
  effectiveNet: string,
  piso: string,
): RutaRamalDesdeGuia {
  const dentroDeCaja = (p: number[]) => puntoEnCaja(eng, p, effectiveNet);
  // Si el ramal existente termina a mitad de la guía, esta es el tronco de la tee.
  // Ese contacto divide el tronco al convertirlo y no determina dónde termina la guía.
  const laterales =
    effectiveNet === 'rci'
      ? candidatosTeeDibujo(
          { ...liveGuide, net: effectiveNet, tipo: 'ramal', piso },
          eng.ramales,
          dentroDeCaja,
        ).filter((c) => c.tronco.id === liveGuide.id)
      : [];
  const aproxPunta = Math.max(3, 20 / (eng.zoom || 1));
  // Un único contacto pegado a la punta puede ser una prolongación con sobrante.
  const esExcedenteDeLlegada =
    laterales.length === 1 &&
    [liveGuide.pts[0], liveGuide.pts.at(-1)!].some(
      ([x, y]) => Math.hypot(x - laterales[0].punto[0], y - laterales[0].punto[1]) <= aproxPunta,
    );
  const omitirLateral =
    laterales.length > 0 && !esExcedenteDeLlegada
      ? (id: string, [x, y]: [number, number]) =>
          laterales.some(
            ({ rama, punto }) => rama.id === id && Math.hypot(x - punto[0], y - punto[1]) < 0.5,
          )
      : undefined;
  const cruceEstricto = findGuideCrossing(eng, liveGuide, effectiveNet, omitirLateral);
  const crossing =
    cruceEstricto ?? findGuideNearCrossing(eng, liveGuide, effectiveNet, omitirLateral);
  let host = eng.ramales.find((r) => r.id === crossing?.ramalId);
  let { pts: guidePts } = resolveRamalEndsFromGuide(
    eng,
    liveGuide,
    crossing,
    !!(cruceEstricto && host && anclaTeeEnTronco(host, cruceEstricto.point)),
  );
  if (effectiveNet === 'rci') {
    /* ROCE de laterales ANTES del recorte (como el dibujo libre): el trazo se
     * desplaza para pasar EXACTO por las puntas ajenas que lo tocan a mitad de
     * cuerpo — sin esto el recorte corta en el primer lateral y las demás
     * uniones ni se clasifican (orig. usuario 2026-12-10). */
    const tmp = {
      id: '__guia_rci__',
      net: effectiveNet,
      tipo: 'ramal',
      padre: null,
      piso,
      pts: guidePts.map((p) => [p[0], p[1]] as [number, number]),
      totalL: 0,
    } as unknown as PlanoRamal;
    ajustarExtremosRci(eng, tmp, { soloRoce: true });
    guidePts = tmp.pts.map((p) => [p[0], p[1]] as [number, number]);
  }
  // RECORTE: si la guía atraviesa un ramal de su red ANTES del cruce elegido, el ramal
  // nuevo se corta en ese primer cruce (mismo criterio que finishRamal: el excedente
  // nunca se rechaza, se recorta y la unión se forma ahí).
  let hostAngOverride: number | null = null;
  {
    const recorte = recortarEnPrimerCruce(guidePts, eng.ramales, effectiveNet, {
      piso,
      dentroDeCaja,
    });
    if (recorte.invalido) {
      return {
        pts: guidePts,
        host,
        cruceEstricto,
        crossing,
        hostAng: null,
        recorteInvalido: true,
        dentroDeCaja,
      };
    }
    if (recorte.cortado) {
      guidePts = recorte.pts;
      host = eng.ramales.find((r) => r.id === recorte.cruce?.ramalId);
      const angs = host ? getPadreHostAngles(host, guidePts[guidePts.length - 1]) : [];
      hostAngOverride = angs[0] ?? null;
    }
  }
  const hostAng = hostAngOverride ?? (crossing ? crossing.angle : null);
  return {
    pts: guidePts,
    host,
    cruceEstricto,
    crossing,
    hostAng,
    recorteInvalido: false,
    dentroDeCaja,
  };
}

/** Voltea el ramal recién creado si su sentido no es el de la red (presión sale de la unión, san/ll drenan hacia ella), igual que el trazo manual. Ej: guía af con el cruce al final → el ramal nace EN la unión mirando hacia afuera, sin modal de sentido. Opera sobre la copia del ramal nuevo, nunca sobre la guía. */
export function aplicarSentidoRamalDesdeGuia(
  eng: PlanoEngine,
  ramal: PlanoRamal,
  effectiveNet: string,
): void {
  if (debeVoltearRamalDeGuia(eng, ramal.pts, effectiveNet)) {
    flipRamalFlow(ramal);
  }
}
