// Orientación de la fusión por extremo: construye el trazado fusionado y el mapa de
// posiciones de accesorios SIN tocar el motor. La operación (finishRamalMergeExtreme.ts)
// aplica este plan al ramal superviviente junto con el chequeo angular y la restauración.
import type { ModoUnionExtremo } from './mergeExtremeEligibility.ts';

/** Modo efectivo tras revertir el entrante en los casos de mismo extremo. Ej:
 *  'nEnd-eStart' = el entrante (ya volteado si hizo falta) precede al anfitrión. */
export type ModoEfectivoUnionExtremo = 'nStart-eEnd' | 'nEnd-eStart';

/** Campos de extremo/accesorios del trazo entrante que la construcción lee (sin mutarlos).
 *  Ej: un rociador guardado en accesorioFin del entrante viaja al extremo lejano. */
export interface AccesoriosExtremoEntrante {
  accMed?: Record<string, string>;
  accesorioInicio?: string;
  accesorioFin?: string;
  diametroInicio?: string;
  diametroFin?: string;
  aparatoInicio?: string;
  aparatoFin?: string;
  sifonLabelIni?: [number, number];
  sifonLabelFin?: [number, number];
  extremosEtiquetas?: Partial<Record<'ini' | 'fin', [number, number]>>;
}

/** Entrada de la construcción pura: modo elegido, puntos de ambos trazos, los campos de
 *  extremo del anfitrión (solo lectura) y los accesorios del entrante.
 *  Ej: modo 'nStart-eEnd', anfitrión [[0,0],[100,0]], entrante [[100,0],[140,0]]. */
export interface ConstruccionUnionExtremoEntrada {
  modo: ModoUnionExtremo;
  ptsEntrantes: number[][];
  ptsAnfitrion: number[][];
  accMedAnfitrion?: Record<string, string>;
  accesorioInicioAnfitrion?: string;
  accesorioFinAnfitrion?: string;
  entrante: AccesoriosExtremoEntrante;
  esRci: boolean;
  /** Las puntas ya conectadas mantienen su posición, por ejemplo en una tee existente. */
  conservarGeometria?: boolean;
}

/** El extremo lejano del entrante, ya resuelto al lado del fusionado donde queda: la
 *  operación asigna cada campo solo si no es undefined (undefined = el entrante no trae
 *  el dato y no se pisa lo del anfitrión). Ej: lado 'fin' con accesorio 'rociador'. */
export interface ExtremoLejanoUnionExtremo {
  lado: 'fin' | 'ini';
  accesorio: string | undefined;
  diametro: string | undefined;
  aparato: string | undefined;
  sifon: [number, number] | undefined;
  etiqueta: [number, number] | undefined;
}

/** Plan de fusión construido: puntos fusionados (quiebre acomodado en rci (Red Contra Incendio)),
 *  índice de unión, mapa accMed nuevo, lado a limpiar y extremo lejano a transferir.
 *  Ej: accMedNuevo { accMed1: 'junHost' } con limpiarLado 'ini'. */
export interface ConstruccionUnionExtremo {
  effInc: number[][];
  effMode: ModoEfectivoUnionExtremo;
  mergedPts: number[][];
  junctionIdx: number;
  objetivoBend: number;
  accMedNuevo: Record<string, string>;
  limpiarLado: 'fin' | 'ini' | null;
  extremoLejano: ExtremoLejanoUnionExtremo;
}

/** Orienta puntos y reparte accesorios de una fusión por extremo, sin mutar las entradas.
 *  En mismo-extremo revierte el entrante (copia), no el anfitrión, para no voltear su flujo.
 *  Ej: anfitrión [[0,0],[100,0]], entrante [[180,0],[100,0]] 'nEnd-eEnd' → mergedPts [[0,0],[100,0],[180,0]]. */
export function construirUnionExtremo(
  entrada: ConstruccionUnionExtremoEntrada,
): ConstruccionUnionExtremo | null {
  const {
    modo,
    ptsEntrantes: incomingPts,
    ptsAnfitrion: targetPts,
    entrante: inc,
    esRci,
  } = entrada;
  // Modos "mismo-extremo" (nStart-eStart, nEnd-eEnd): ambos extremos del trazo
  // nuevo y del target coinciden en la unión (ambas colas o ambas cabezas). Para
  // que el flujo CONTINÚE el del target (no se voltee), se revierte el TRAZO
  // NUEVO (incoming), no el target — el target preserva pts/flujo/accesorios/
  // _tribReversed intactos. El modo efectivo pasa al "extremo opuesto".
  let effInc = incomingPts;
  let effMode: ModoEfectivoUnionExtremo = modo as ModoEfectivoUnionExtremo;
  if (modo === 'nStart-eStart') {
    effInc = incomingPts.toReversed();
    effMode = 'nEnd-eStart';
  } else if (modo === 'nEnd-eEnd') {
    effInc = incomingPts.toReversed();
    effMode = 'nStart-eEnd';
  }
  let mergedPts: number[][] | null = null;
  if (effMode === 'nStart-eEnd') mergedPts = [...targetPts, ...effInc.slice(1)];
  else if (effMode === 'nEnd-eStart') mergedPts = [...effInc.slice(0, -1), ...targetPts];
  // Nota: el caso nStart-e* ya debería haber sido capturado como "continuar" en
  // handleLineDown al empezar, pero se deja como fallback por si llega aquí.
  if (!mergedPts || mergedPts.length < 2) return null;
  // mover accesorio del extremo de target que se vuelve interior a accMed
  const junctionIdx = effMode === 'nStart-eEnd' ? targetPts.length - 1 : effInc.length - 1;
  let objetivoBend = 0;
  /* rci: el quiebre se ACOMODA al ángulo legal exacto (0°/45°/90° desde el sentido
   * del anfitrión): el lado saliente se gira rígido alrededor de la unión hasta el
   * legal más cercano — sin esto el trazo llegaba torcido unos grados y el codo de
   * 90° se dibujaba sobre una vertical chueca (orig. usuario). */
  if (
    esRci &&
    !entrada.conservarGeometria &&
    mergedPts.length > junctionIdx + 1 &&
    junctionIdx >= 1
  ) {
    const J = mergedPts[junctionIdx];
    const pPrev = mergedPts[junctionIdx - 1];
    const pNext = mergedPts[junctionIdx + 1];
    const dirIn = Math.atan2(J[1] - pPrev[1], J[0] - pPrev[0]);
    const dirOut = Math.atan2(pNext[1] - J[1], pNext[0] - J[0]);
    let bend = dirOut - dirIn;
    while (bend > Math.PI) bend -= 2 * Math.PI;
    while (bend < -Math.PI) bend += 2 * Math.PI;
    const bendDeg = (Math.abs(bend) * 180) / Math.PI;
    const objetivo = [0, 45, 90].reduce(
      (best, c) => (Math.abs(c - bendDeg) < Math.abs(best - bendDeg) ? c : best),
      0,
    );
    objetivoBend = objetivo;
    const signo = bend < 0 ? -1 : 1;
    let delta = (signo * (objetivo * Math.PI)) / 180 - bend;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    while (delta < -Math.PI) delta += 2 * Math.PI;
    if (Math.abs(delta) > 1e-9) {
      const nuevoAlFinal = effMode === 'nStart-eEnd';
      if (!nuevoAlFinal) delta = -delta;
      const cosD = Math.cos(delta);
      const sinD = Math.sin(delta);
      mergedPts = mergedPts.map((p, i) => {
        if (nuevoAlFinal ? i <= junctionIdx : i >= junctionIdx) return p;
        const dx = p[0] - J[0];
        const dy = p[1] - J[1];
        return [J[0] + dx * cosD - dy * sinD, J[1] + dx * sinD + dy * cosD];
      });
    }
  }
  // Si el extremo de target que se interioriza tenía accesorio, pasarlo a accMed
  const accToMove =
    effMode === 'nStart-eEnd' ? entrada.accesorioFinAnfitrion : entrada.accesorioInicioAnfitrion;
  /* ponytail (pre-existente, copiado fiel): el DIÁMETRO del extremo que se
   * interioriza se descarta con el accesorio movido — solo el glifo viaja a
   * accMed. Recuperarlo exige un campo _diamMed que hoy no existe. La operación
   * limpia accesorio y diámetro de ese lado (limpiarLado) al aplicar el plan. */
  const limpiarLado: 'fin' | 'ini' | null = accToMove
    ? effMode === 'nStart-eEnd'
      ? 'fin'
      : 'ini'
    : null;
  // Guardar accMed original antes de modificar
  const origAccMed = { ...(entrada.accMedAnfitrion || {}) };
  let newAccMed: Record<string, string> = { ...origAccMed };
  if (accToMove) {
    // para nStart-eEnd el junction está al final de target (no requiere shift)
    // para nEnd-eStart el junction está al inicio de la porción target desplazada
    if (effMode === 'nStart-eEnd') {
      newAccMed[`accMed${junctionIdx}`] = accToMove;
    }
    // En nEnd-eStart se añade después del shift, más abajo.
  }
  // Reindexar accMed cuando el merge antepone puntos (nEnd-eStart)
  if (effMode === 'nEnd-eStart') {
    const shift = effInc.length - 1;
    const shifted: Record<string, string> = {};
    for (const [k, v] of Object.entries(origAccMed)) {
      const m = k.match(/^accMed(\d+)$/);
      if (!m) {
        shifted[k] = v;
        continue;
      }
      const idx = parseInt(m[1], 10);
      shifted[`accMed${idx + shift}`] = v;
    }
    newAccMed = shifted;
    if (accToMove) newAccMed[`accMed${junctionIdx}`] = accToMove;
  }
  /* Los accesorios del trazo ENTRANTE (rociadores dibujados al crearlo, o al
   * arrastrarlo ya existente) viajan a sus vértices del trazado fusionado —
   * sin esto la fusión los perdía (ped. usuario 2026-12-10). */
  if (inc.accMed) {
    const rev = modo === 'nStart-eStart' || modo === 'nEnd-eEnd';
    const L = effInc.length;
    for (const [k, v] of Object.entries(inc.accMed)) {
      const m = k.match(/^accMed(\d+)$/);
      if (!m || !v) continue;
      const ei = rev ? L - 1 - parseInt(m[1], 10) : parseInt(m[1], 10);
      if (ei < 0 || ei >= L) continue;
      const mi = effMode === 'nStart-eEnd' ? targetPts.length - 1 + ei : ei;
      const clave = `accMed${mi}`;
      if (!newAccMed[clave]) newAccMed[clave] = v;
    }
  }
  /* Los EXTREMOS del entrante también viajan: el extremo que no toca la unión
   * se convierte en el extremo nuevo del fusionado — en el lado que dicten el
   * modo efectivo y si el entrante se revirtió (effInc al revés) — y el
   * accesorio del extremo que sí toca la unión queda en la unión como
   * vértice interior (accMed, si ese hueco está libre). Antes solo viajaba
   * accMed: un rociador en accesorioFin del entrante desaparecía al fusionar
   * por arrastre. Solo se asigna lo que el entrante trae: undefined = trazo
   * nuevo sin el dato, no se pisa lo del anfitrión (lo respeta la operación). */
  const incRev = modo === 'nStart-eStart' || modo === 'nEnd-eEnd';
  const incFarEsFin = effMode === 'nStart-eEnd' ? !incRev : incRev;
  // El lado destino lo dicta el modo EFECTIVO (nStart-eEnd → fin del anfitrión,
  // nEnd-eStart → inicio); el extremo ORIGEN del entrante lo dicta incFarEsFin.
  // En los modos revertidos ambos difieren (ej. nEnd-eEnd: origen inicio → destino fin).
  const extremoLejano: ExtremoLejanoUnionExtremo = {
    lado: effMode === 'nStart-eEnd' ? 'fin' : 'ini',
    accesorio: incFarEsFin ? inc.accesorioFin : inc.accesorioInicio,
    diametro: incFarEsFin ? inc.diametroFin : inc.diametroInicio,
    aparato: incFarEsFin ? inc.aparatoFin : inc.aparatoInicio,
    sifon: incFarEsFin ? inc.sifonLabelFin : inc.sifonLabelIni,
    etiqueta: incFarEsFin ? inc.extremosEtiquetas?.fin : inc.extremosEtiquetas?.ini,
  };
  const incJunAcc = incFarEsFin ? inc.accesorioInicio : inc.accesorioFin;
  if (incJunAcc && !newAccMed[`accMed${junctionIdx}`])
    newAccMed[`accMed${junctionIdx}`] = incJunAcc;
  return {
    effInc,
    effMode,
    mergedPts,
    junctionIdx,
    objetivoBend,
    accMedNuevo: newAccMed,
    limpiarLado,
    extremoLejano,
  };
}
