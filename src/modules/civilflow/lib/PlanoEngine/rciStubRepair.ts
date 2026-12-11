/**
 * Reparación al CARGAR un plano: un split rci cuyo corte cae casi encima de un vértice
 * deja un tramo "aguas abajo" degenerado (p. ej. 0,013 m). Ese muñón es el que impide
 * que el ramal entrante y el saliente se vean como UNO solo — hay que reabsorberlo en
 * el ramal que llega a su punta antes de la autodetección de conexiones.
 *
 * Solo toca muñones DEGENERADOS: red rci, marcado por el motor (`bloqueado` +
 * `mergesFrom`), DOS puntos y longitud real < 5 cm. Una pieza aguas abajo legítima
 * (p. ej. 2,0 m) NO se toca: reabsorberla desharía todos los splits y movería las
 * intersecciones al recargar (bug 2026-12-10). Un trazo dibujado a mano nunca se toca.
 */
import type { IPlanoEngineCore, PlanoRamal } from './PlanoState.ts';
import { calculateRamalLength } from './ramalMeasure.ts';
import { _midpoint } from './drawingUtils.ts';
const TOL_PUNTO = 0.5;
/** La unión puede caer a unos px de un vértice (snap de llegada 30/zoom). */
const TOL_UNION = 2;
/** Longitud máxima del muñón degenerado: por encima es una pieza de split legítima. */
const LONGITUD_MAX_M = 0.05;

/** Cuenta cuántos ramales DISTINTOS del muñón y del entrante terminan en este punto: al
 *  reabsorber, los brazos que quedan son 1 (este conteo) + el entrante. 1 = codo, 2+ = tee
 *  (antes bastaba UN ramal para declarar tee y se perdía el accesorio de un codo real). */
function contarOtrosBrazos(engine: IPlanoEngineCore, punto: number[], excluir: string[]): number {
  const ids = new Set<string>();
  for (const r of engine.ramales) {
    if (excluir.includes(r.id) || ids.has(r.id)) continue;
    if (r.net !== 'rci' || !r.pts || r.pts.length < 2) continue;
    if (
      [r.pts[0], r.pts[r.pts.length - 1]].some(
        (p) => Math.hypot(p[0] - punto[0], p[1] - punto[1]) <= TOL_PUNTO * 2,
      )
    ) {
      ids.add(r.id);
    }
  }
  return ids.size;
}

/**
 * Al abrir un plano, reabsorbe los muñones rci (Red Contra Incendio) degenerados en el
 * ramal que llega a su punta, para que el corte se vea como un solo trazo. Transfiere
 * el accesorio y demás datos del extremo lejano; si algo no se puede conservar, omite
 * la reparación. Ej: muñón de 0,013 m con codo → el ramal queda continuo con su codo.
 */
export function reabsorberMuonesRci(engine: IPlanoEngineCore): number {
  const muones = engine.ramales.filter(
    (r) =>
      r.net === 'rci' &&
      r.bloqueado === true &&
      Array.isArray(r.mergesFrom) &&
      r.mergesFrom.length >= 2 &&
      r.pts?.length === 2 &&
      calculateRamalLength(r.pts, engine) < LONGITUD_MAX_M,
  );
  let reparados = 0;
  for (const mun of muones) {
    /* El anfitrión puede coincidir con CUALQUIER extremo del muñón (en tus datos
     * reales RRCI7 y RRCI9 comparten el FIN, no el inicio). */
    const cabos: Array<{ union: number[]; lejano: number[]; alFinMun: boolean }> = [
      { union: mun.pts[0], lejano: mun.pts[1], alFinMun: false },
      { union: mun.pts[1], lejano: mun.pts[0], alFinMun: true },
    ];
    let entrante: PlanoRamal | null = null;
    let cabo: (typeof cabos)[number] | null = null;
    let alFin = false;
    /* El muñón mide menos que la tolerancia de unión: un extremo del entrante puede
     * quedar a <TOL de AMBOS cabos. Se evalúan los dos y gana el cabo MÁS CERCANO al
     * extremo del entrante (con el dueño del split como desempate) — quedarse con el
     * primer cabo que matchea elegía la orientación equivocada. */
    let mejorDist = Infinity;
    let mejorEsDueno = false;
    for (const c of cabos) {
      const candidatos = engine.ramales.filter((r) => {
        if (r.id === mun.id || r.net !== 'rci' || r.pts?.length < 2) return false;
        const last = r.pts[r.pts.length - 1];
        return (
          Math.hypot(last[0] - c.union[0], last[1] - c.union[1]) < TOL_UNION ||
          Math.hypot(r.pts[0][0] - c.union[0], r.pts[0][1] - c.union[1]) < TOL_UNION
        );
      });
      /* El dueño del split (mergesFrom[0]) manda sobre el lateral que también llega
       * al punto: reabsorber en él recompone el trazo original partido; hacerlo en el
       * lateral corría su punta y movía la intersección al recargar. */
      const hit = candidatos.find((r) => r.id === mun.mergesFrom![0]) ?? candidatos[0];
      if (!hit) continue;
      const dIni = Math.hypot(hit.pts[0][0] - c.union[0], hit.pts[0][1] - c.union[1]);
      const dFin = Math.hypot(
        hit.pts[hit.pts.length - 1][0] - c.union[0],
        hit.pts[hit.pts.length - 1][1] - c.union[1],
      );
      const dist = Math.min(dIni, dFin);
      const esDueno = hit.id === mun.mergesFrom![0];
      if (
        dist < mejorDist - 1e-9 ||
        (Math.abs(dist - mejorDist) <= 1e-9 && esDueno && !mejorEsDueno)
      ) {
        entrante = hit;
        cabo = c;
        alFin = dFin <= dIni;
        mejorDist = dist;
        mejorEsDueno = esDueno;
      }
    }
    if (!entrante || !cabo) continue;
    const fin = cabo.lejano;
    /* Brazos REALES en el extremo lejano tras reabsorber: 1 vecino = codo (se conserva el
     * accesorio), 2+ = tee (el símbolo lo dibuja la unión, pero el resto de datos del
     * extremo se preserva igual). Antes un solo vecino ya declaraba tee y se perdía el
     * accesorio de un codo. */
    const esTee = contarOtrosBrazos(engine, fin, [mun.id, entrante.id]) >= 2;
    /* Orientaciones: el extremo LEJANO del muñón es su fin si la unión cayó en su
     * inicio (alFinMun=false) y su inicio en caso contrario. Ese extremo pasa a ser
     * el fin del entrante si este recibió por su fin (alFin) o su inicio si recibió
     * por ahí. La transferencia va de ese lado del muñón a ese lado del entrante —
     * antes solo se transfería fin→fin y las otras tres combinaciones perdían el
     * accesorio lejano al abrir el plano. */
    const munLejanoEsFin = !cabo.alFinMun;
    const destEsFin = alFin;
    const idxUnionMun = munLejanoEsFin ? 0 : 1;
    const idxFarMun = 1 - idxUnionMun;
    const idxUnionEntrante = destEsFin ? entrante.pts.length - 1 : 0;
    const accFarMun = mun.accMed?.[`accMed${idxFarMun}`];
    const farMun = {
      accesorio: munLejanoEsFin ? mun.accesorioFin : mun.accesorioInicio,
      diametro: munLejanoEsFin ? mun.diametroFin : mun.diametroInicio,
      aparato: munLejanoEsFin ? mun.aparatoFin : mun.aparatoInicio,
      sifonLabel: munLejanoEsFin ? mun.sifonLabelFin : mun.sifonLabelIni,
      conn: munLejanoEsFin ? mun.fin : mun.ini,
      etiqueta: mun.extremosEtiquetas?.[munLejanoEsFin ? 'fin' : 'ini'],
    };
    // Datos en conflicto o en riesgo de perderse con la fusión → omitir la reparación
    // (conservar la pieza es preferible a perder datos al abrir).
    const unionMunAcc = munLejanoEsFin ? mun.accesorioInicio : mun.accesorioFin;
    const unionMunAp = munLejanoEsFin ? mun.aparatoInicio : mun.aparatoFin;
    const destAcc = destEsFin ? entrante.accesorioFin : entrante.accesorioInicio;
    const destAp = destEsFin ? entrante.aparatoFin : entrante.aparatoInicio;
    const destDiam = destEsFin ? entrante.diametroFin : entrante.diametroInicio;
    const destConn = destEsFin ? entrante.fin : entrante.ini;
    // En tee el accesorio del extremo lejano es el símbolo de la unión (un codo del
    // split): no se transfiere ni bloquea. Un accesorio de unión que NO es codo (p. ej.
    // un rociador) sí sería una pérdida y bloquea.
    const simboloDeUnion = /codo|tee/i;
    /* En tee real el símbolo de la unión (codo/tee del split) lo redibuja la unión y no se
     * transfiere. Pero un accesorio NO regenerable en la punta lejana (rociador, válvula…),
     * propio o en accMed, se perdería al eliminar la pieza: en ese caso se OMITE la
     * reparación (conservar la pieza es preferible a perder datos al abrir, R/A-01). */
    const farNoRegenerable =
      esTee &&
      ((!!farMun.accesorio && !simboloDeUnion.test(farMun.accesorio)) ||
        (!!accFarMun && !simboloDeUnion.test(accFarMun)));
    const unionMunAccMed = mun.accMed?.[`accMed${idxUnionMun}`];
    if (
      unionMunAp ||
      (unionMunAcc && (esTee ? !simboloDeUnion.test(unionMunAcc) : true)) ||
      (unionMunAccMed && (esTee ? !simboloDeUnion.test(unionMunAccMed) : true)) ||
      entrante.accMed?.[`accMed${idxUnionEntrante}`] ||
      (destAcc && (esTee ? !simboloDeUnion.test(destAcc) : true)) ||
      (!esTee && accFarMun && farMun.accesorio) ||
      farNoRegenerable ||
      destAp ||
      destDiam ||
      (destConn && destConn !== mun.id && destConn !== mun.label)
    ) {
      continue;
    }
    entrante.pts = alFin ? [...entrante.pts.slice(0, -1), fin] : [fin, ...entrante.pts.slice(1)];
    entrante.totalL = calculateRamalLength(entrante.pts, engine);
    const [mx, my] = _midpoint(entrante.pts);
    entrante.labelX = mx;
    entrante.labelY = my;
    {
      const accesorioFar = esTee ? '' : farMun.accesorio || accFarMun || '';
      const etiquetaFar = farMun.etiqueta;
      if (destEsFin) {
        entrante.accesorioFin = accesorioFar;
        entrante.diametroFin = farMun.diametro || '';
        entrante.aparatoFin = farMun.aparato || '';
        if (farMun.sifonLabel) entrante.sifonLabelFin = farMun.sifonLabel;
        entrante.fin = farMun.conn || '';
        if (etiquetaFar) {
          entrante.extremosEtiquetas = { ...(entrante.extremosEtiquetas || {}), fin: etiquetaFar };
        }
      } else {
        entrante.accesorioInicio = accesorioFar;
        entrante.diametroInicio = farMun.diametro || '';
        entrante.aparatoInicio = farMun.aparato || '';
        if (farMun.sifonLabel) entrante.sifonLabelIni = farMun.sifonLabel;
        entrante.ini = farMun.conn || '';
        if (etiquetaFar) {
          entrante.extremosEtiquetas = { ...(entrante.extremosEtiquetas || {}), ini: etiquetaFar };
        }
      }
    }
    // La genealogía del split ahora vive en el ramal que se quedó con todo el recorrido.
    entrante.mergesFrom = [
      entrante.id,
      ...(mun.mergesFrom || []).filter((id) => id !== entrante.id),
    ] as [string, string];
    engine.ramales = engine.ramales.filter((r) => r.id !== mun.id) as PlanoRamal[];
    reparados++;
  }
  return reparados;
}
