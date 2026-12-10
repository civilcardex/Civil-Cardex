// Continuación de ramal por LLEGADA a extremo (merge): si un ramal nuevo aterriza
// exactamente en el extremo de otro (misma red), extiende el existente en vez de crear
// uno separado — el quiebre queda como vértice interior y el codo 45/90 se dibuja solo.
// Contrato: true = merge consumido (el caller termina); false/excepción = crear normal.
import type { PlanoActiveRamal, PlanoRamal, IPlanoEngineCore } from './PlanoState.ts';
import { allocTributaryNumber, relabelTribChain } from './PlanoState.ts';
import { devError } from '../../../../utils/devError.ts';
import { angleAtHalfLength, sameNetGroup } from './drawingAngles.ts';
import { _statusMsg, calculateRamalLength } from './ramalMeasure.ts';
import { checkRamalAnglesExcludingConnections } from './junctionAutoSplit.ts';
import {
  _midpoint,
  maxDiametroLabel,
  ramalDischargeEnd,
  ramalContinuesPast,
} from './drawingUtils.ts';
import { distToPolyline } from '../shared/geometry';
import { anclaTeeEnTronco, primerCruceEstricto } from './intersectionTrim.ts';
import { cercaExtremoRci } from './rciEndJunction.ts';

/**
 * Intenta el merge por extremo del ramal en curso. Mueve accesorios de extremo a accMed
 * con reindex, hereda diámetro solo de ALIMENTADORES (el máximo ciego ponía diámetro a
 * trazos que entregan) y revierte TODO si el ángulo no valida (caerá a creación normal).
 * @returns true si el merge consumió el trazo (el caller debe terminar); false para seguir.
 */
export function tryMergeExtensionPorExtremo(
  engine: IPlanoEngineCore,
  activo = engine.activeRamal,
): boolean {
  if (!activo) return false;
  const incomingPts = activo.pts;
  // rci: la llegada a un EXTREMO ajeno SÍ fusiona como continuación, igual que en AF
  // (ped. usuario 2026-12-09: «debe ser la continuación del primero», con el quiebre
  // acomodado a 90°) — aunque el otro extremo apoye en otra red (la continuación termina
  // en tee sobre ella). Solo se bloquea si la punta destino ya no está libre (tee de 3
  // brazos) o si el punto cae sobre un bajante (laterales separados).
  if (incomingPts.length >= 2 && !activo.id) {
    const TOL = 0.5;
    /* Coincidencia de extremos al fusionar: en rci se usa el umbral de snap al arrancar
     * (30/zoom, el mismo con el que AF continúa al clicar un extremo) — el trazo real
     * llega a unos px de la punta y con 0,5 px no fusionaba, nacia ramal separado y
     * torcido (orig. usuario). El punto de unión queda exacto en el extremo del anfitrión
     * porque el punto cercano del entrante se descarta al empalmar. */
    const zoomFin = engine.zoom && engine.zoom > 0 ? engine.zoom : 1;
    const esRci = activo.net === 'rci';
    /* Tolerancia de coincidencia de extremos: 30 px de PANTALLA (30/zoom de plano) con
     * piso en METROS (0,30 m de la escala del trazo entrante): a zoom alto el umbral en
     * px de plano se estrechaba y un overshoot corto al pasar la punta no fusionaba
     * (orig. usuario 2026-12-10, vertical largo a zoom alto). */
    const pxPorMInc =
      activo.totalL && activo.totalL > 0
        ? incomingPts.reduce(
            (s, p, i) =>
              i === 0
                ? 0
                : s + Math.hypot(p[0] - incomingPts[i - 1][0], p[1] - incomingPts[i - 1][1]),
            0,
          ) / activo.totalL
        : 0;
    const TOL_FIN = esRci ? Math.max(TOL, 30 / zoomFin, 0.3 * pxPorMInc) : TOL;
    const piso = String(engine.nivelActual?.n ?? '');
    const mismoPiso = (r: PlanoRamal) => !piso || !r.piso || r.piso === piso;
    const isBajanteCode = (v: string) => engine.bajantes.some((b) => (b.code || b.id) === v);
    // Un punto que coincide con la posición de un bajante NO es una continuación entre ramales:
    // dos ramales que terminan en el mismo bajante son laterales separados (Y doble), no un
    // ramal extendido. Si el extremo coincidente cae sobre un bajante, se omite el merge.
    const onBajantePos = (p: number[]) =>
      engine.bajantes.some((b) => Math.hypot(b.x - p[0], b.y - p[1]) < TOL);
    const nStart = incomingPts[0];
    const nEnd = incomingPts[incomingPts.length - 1];
    if (onBajantePos(nStart) || onBajantePos(nEnd)) {
      // no mergear — dejar crear el ramal separado que conecta al bajante
    } else {
      let target: PlanoRamal | null = null;
      let mode: 'nStart-eStart' | 'nStart-eEnd' | 'nEnd-eStart' | 'nEnd-eEnd' | null = null;
      let destinoLibre = true;
      let menorDistancia = TOL_FIN;
      const terminaEnCuerpo = (punta: number[], anterior: number[]) => {
        if (
          engine.ramales.some(
            (r) =>
              r.net === 'rci' &&
              mismoPiso(r) &&
              r.pts?.length >= 2 &&
              !cercaExtremoRci(punta, r) &&
              !!anclaTeeEnTronco(r, punta),
          )
        )
          return true;
        const cruce = primerCruceEstricto([anterior, punta], engine.ramales, 'rci', { piso });
        const cruzado = engine.ramales.find((r) => r.id === cruce?.ramalId);
        if (!cruce || !cruzado) return false;
        /* Un lateral que el trazo cruza camino a la punta NO bloquea: su punta queda a
         * ≤TOL_FIN del cruce (el trazo pasa junto a su extremo, o lo sobrepasa unos px
         * dibujando). Bloquea solo cruzar un CUERPO ajeno lejos de sus extremos — la
         * llegada en tee de verdad (orig. usuario 2026-12-10: vertical largo que pasa
         * por extremos de otros ramales y termina en otro extremo no fusionaba). */
        const dExtremoCruzado = Math.min(
          Math.hypot(cruce.punto[0] - cruzado.pts[0][0], cruce.punto[1] - cruzado.pts[0][1]),
          Math.hypot(
            cruce.punto[0] - cruzado.pts.at(-1)![0],
            cruce.punto[1] - cruzado.pts.at(-1)![1],
          ),
        );
        /* Y el cruce debe estar JUNTO a la punta (llegada en tee): un lateral cruzado a
         * mitad del trazo largo no bloquea aunque su punta sobrepase la línea por más
         * que TOL_FIN (ped. usuario 2026-12-10: vertical que pasa varios extremos y
         * termina en otro extremo no fusionaba). */
        const dCruceAPunta = Math.hypot(cruce.punto[0] - punta[0], cruce.punto[1] - punta[1]);
        return dExtremoCruzado > TOL_FIN && dCruceAPunta <= TOL_FIN;
      };
      const puedeAjustarInicio = !esRci || !terminaEnCuerpo(nStart, incomingPts[1]);
      const puedeAjustarFin = !esRci || !terminaEnCuerpo(nEnd, incomingPts[incomingPts.length - 2]);
      // ¿El extremo `ep` de `ex` está LIBRE (no toca otro ramal)? Para tributarios solo se
      // mergea la extensión por la PUNTA LIBRE; si el punto coincide con el padre (la tee),
      // es un segundo tributario llegando al tronco → no mergear (formaría unión T).
      const isFreeTip = (ex: PlanoRamal, ep: number[]): boolean => {
        for (const o of engine.ramales) {
          if (o.id === ex.id || !o.pts || o.pts.length < 2) continue;
          if (!sameNetGroup(o.net, ex.net) || (esRci && !mismoPiso(o))) continue;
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
      };
      for (const ex of engine.ramales) {
        if (ex.net !== activo.net || (esRci && !mismoPiso(ex))) continue;
        if (!ex.pts || ex.pts.length < 2) continue;
        // Ramales y tributarios se extienden por llegada a extremo (mismo tipo). La
        // extensión de un tributario mergea en el mismo (la punta libre se vuelve
        // vértice interior → el codo 45°/90° se dibuja solo); si el punto es la tee
        // con el padre, NO se mergea (sería un segundo tributario uniéndose al tronco).
        if (ex.tipo !== activo.tipo) continue;
        const eStart = ex.pts[0];
        const eEnd = ex.pts[ex.pts.length - 1];
        const trib = ex.tipo === 'tributario';
        /* rci: la punta destino ocupada por otro EXTREMO coincidente no bloquea (ese ramal
         * llega al punto ya fusionado: RRCI4+spine quedan uno solo y ROC-26 llega ahí,
         * ped. usuario 2026-12-10). Sí bloquea un CUERPO que atraviesa la punta por su
         * interior (tee sobre cuerpo continua: fusionar ahí robaría la unión). */
        const cuerpoAtraviesaDestino = (ep: number[]): boolean => {
          for (const o of engine.ramales) {
            if (o.id === ex.id || !o.pts || o.pts.length < 2) continue;
            if (!sameNetGroup(o.net, ex.net) || (esRci && !mismoPiso(o))) continue;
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
        };
        const ok = (exEp: number[], exRef: string | null | undefined) =>
          !(exRef && isBajanteCode(exRef)) &&
          !(trib && !isFreeTip(ex, exEp)) &&
          !(esRci && cuerpoAtraviesaDestino(exEp));
        // En RCI gana el extremo libre más cercano. Tocar o atravesar el cuerpo de un ramal
        // impide el ajuste de esa punta a otro extremo cercano, pero conserva un empalme exacto.
        for (const [nuevo, existente, ref, candidato, puedeAjustar] of [
          [nStart, eStart, ex.ini, 'nStart-eStart', puedeAjustarInicio],
          [nStart, eEnd, ex.fin, 'nStart-eEnd', puedeAjustarInicio],
          [nEnd, eStart, ex.ini, 'nEnd-eStart', puedeAjustarFin],
          [nEnd, eEnd, ex.fin, 'nEnd-eEnd', puedeAjustarFin],
        ] as const) {
          const distancia = Math.hypot(nuevo[0] - existente[0], nuevo[1] - existente[1]);
          if (distancia >= menorDistancia || (!puedeAjustar && distancia >= TOL)) continue;
          if (!ok(existente, ref)) continue;
          target = ex;
          mode = candidato;
          destinoLibre = isFreeTip(ex, existente);
          menorDistancia = distancia;
          if (!esRci) break;
        }
        if (target && (!esRci || menorDistancia === 0)) break;
      }
      if (target && mode) {
        // Snapshot del estado original de target para revertir TODO si el ángulo no valida
        const snap = {
          pts: target.pts,
          totalL: target.totalL,
          accMed: target.accMed,
          accesorioInicio: target.accesorioInicio,
          accesorioFin: target.accesorioFin,
          diametroInicio: target.diametroInicio,
          diametroFin: target.diametroFin,
          aparatoInicio: target.aparatoInicio,
          aparatoFin: target.aparatoFin,
          sifonLabelIni: target.sifonLabelIni,
          sifonLabelFin: target.sifonLabelFin,
          extremosEtiquetas: target.extremosEtiquetas,
          diametro: target.diametro,
          labelX: target.labelX,
          labelY: target.labelY,
          labelAngle: target.labelAngle,
        };
        // Modos "mismo-extremo" (nStart-eStart, nEnd-eEnd): ambos extremos del trazo
        // nuevo y del target coinciden en la unión (ambas colas o ambas cabezas). Para
        // que el flujo CONTINÚE el del target (no se voltee), se revierte el TRAZO
        // NUEVO (incoming), no el target — el target preserva pts/flujo/accesorios/
        // _tribReversed intactos. El modo efectivo pasa al "extremo opuesto".
        let effInc = incomingPts;
        let effMode: 'nStart-eEnd' | 'nEnd-eStart' = mode as 'nStart-eEnd' | 'nEnd-eStart';
        if (mode === 'nStart-eStart') {
          effInc = incomingPts.toReversed();
          effMode = 'nEnd-eStart';
        } else if (mode === 'nEnd-eEnd') {
          effInc = incomingPts.toReversed();
          effMode = 'nStart-eEnd';
        }
        let mergedPts: number[][] | null = null;
        if (effMode === 'nStart-eEnd') mergedPts = [...target.pts, ...effInc.slice(1)];
        else if (effMode === 'nEnd-eStart') mergedPts = [...effInc.slice(0, -1), ...target.pts];
        // Nota: el caso nStart-e* ya debería haber sido capturado como "continuar" en
        // handleLineDown al empezar, pero se deja como fallback por si llega aquí.
        if (mergedPts && mergedPts.length >= 2) {
          // mover accesorio del extremo de target que se vuelve interior a accMed
          const junctionIdx = effMode === 'nStart-eEnd' ? target.pts.length - 1 : effInc.length - 1;
          let objetivoBend = 0;
          /* rci: el quiebre se ACOMODA al ángulo legal exacto (0°/45°/90° desde el sentido
           * del anfitrión): el lado saliente se gira rígido alrededor de la unión hasta el
           * legal más cercano — sin esto el trazo llegaba torcido unos grados y el codo de
           * 90° se dibujaba sobre una vertical chueca (orig. usuario). */
          if (esRci && mergedPts.length > junctionIdx + 1 && junctionIdx >= 1) {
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
            effMode === 'nStart-eEnd' ? target.accesorioFin : target.accesorioInicio;
          const diamToMove = effMode === 'nStart-eEnd' ? target.diametroFin : target.diametroInicio;
          // Guardar accMed original antes de modificar
          const origAccMed = { ...(target.accMed || {}) };
          let newAccMed: Record<string, string> = { ...origAccMed };
          if (accToMove) {
            // para nStart-eEnd el junction está al final de target (no requiere shift)
            // para nEnd-eStart el junction está al inicio de la porción target desplazada
            if (effMode === 'nStart-eEnd') {
              newAccMed[`accMed${junctionIdx}`] = accToMove;
              target.accesorioFin = '';
              target.diametroFin = '';
            } else {
              // nEnd-eStart: se añadirá después del shift en junctionIdx
              target.accesorioInicio = '';
              target.diametroInicio = '';
            }
            // ponytail (pre-existente, copiado fiel): el DIÁMETRO del extremo que se
            // interioriza se descarta con el accesorio movido — solo el glifo viaja a
            // accMed. Recuperarlo exige un campo _diamMed que hoy no existe.
            void diamToMove;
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
          const accInc = (activo as PlanoRamal).accMed;
          if (accInc) {
            const rev = mode === 'nStart-eStart' || mode === 'nEnd-eEnd';
            const L = effInc.length;
            for (const [k, v] of Object.entries(accInc)) {
              const m = k.match(/^accMed(\d+)$/);
              if (!m || !v) continue;
              const ei = rev ? L - 1 - parseInt(m[1], 10) : parseInt(m[1], 10);
              if (ei < 0 || ei >= L) continue;
              const mi = effMode === 'nStart-eEnd' ? snap.pts.length - 1 + ei : ei;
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
           * nuevo sin el dato, no se pisa lo del anfitrión. */
          const inc = activo as PlanoRamal;
          const incRev = mode === 'nStart-eStart' || mode === 'nEnd-eEnd';
          const incFarEsFin = effMode === 'nStart-eEnd' ? !incRev : incRev;
          const incFarAcc = incFarEsFin ? inc.accesorioFin : inc.accesorioInicio;
          const incFarDiam = incFarEsFin ? inc.diametroFin : inc.diametroInicio;
          const incFarAp = incFarEsFin ? inc.aparatoFin : inc.aparatoInicio;
          const incFarSifon = incFarEsFin ? inc.sifonLabelFin : inc.sifonLabelIni;
          const incFarEtq = inc.extremosEtiquetas?.[incFarEsFin ? 'fin' : 'ini'];
          const incJunAcc = incFarEsFin ? inc.accesorioInicio : inc.accesorioFin;
          if (effMode === 'nStart-eEnd') {
            if (incFarAcc != null) target.accesorioFin = incFarAcc;
            if (incFarDiam != null) target.diametroFin = incFarDiam;
            if (incFarAp != null) target.aparatoFin = incFarAp;
            if (incFarSifon != null) target.sifonLabelFin = incFarSifon;
            if (incFarEtq)
              target.extremosEtiquetas = { ...(target.extremosEtiquetas || {}), fin: incFarEtq };
          } else {
            if (incFarAcc != null) target.accesorioInicio = incFarAcc;
            if (incFarDiam != null) target.diametroInicio = incFarDiam;
            if (incFarAp != null) target.aparatoInicio = incFarAp;
            if (incFarSifon != null) target.sifonLabelIni = incFarSifon;
            if (incFarEtq)
              target.extremosEtiquetas = { ...(target.extremosEtiquetas || {}), ini: incFarEtq };
          }
          if (incJunAcc && !newAccMed[`accMed${junctionIdx}`])
            newAccMed[`accMed${junctionIdx}`] = incJunAcc;
          target.accMed = newAccMed;
          /* rci con quiebre: estampar el codo en el vértice de unión para que el arco se
           * dibuje y cuente (sin pisar un accesorio ya movido ahí, p. ej. un rociador; y
           * sin destino libre hay 3 brazos: el símbolo es la tee, no el codo). */
          if (esRci && objetivoBend >= 45 && destinoLibre) {
            const claveJ = `accMed${junctionIdx}`;
            if (!newAccMed[claveJ])
              newAccMed[claveJ] = objetivoBend >= 90 ? 'codo90rc' : 'codo45rc';
          }
          // Validar ángulos del trazado resultante (excluyendo conexiones)
          target.pts = mergedPts;
          target.totalL = calculateRamalLength(mergedPts, engine);
          const [labX, labY] = _midpoint(mergedPts);
          target.labelX = labX;
          target.labelY = labY;
          if (target.labelAngle == null) target.labelAngle = angleAtHalfLength(mergedPts);
          // Herencia de diámetro en la extensión: si el ramal extendido quedó sin diámetro,
          // adopta el MAYOR solo de sus ALIMENTADORES (ramales que descargan sobre la pieza
          // fusionada) — igual que la creación. El máximo ciego ponía diámetro a trazos que
          // entregan (el usuario pide vacío; "Diámetros pendientes" lo marcará hasta asignarlo).
          // Extensión de tributario: la cadena re-etiqueta con la raíz ACTUAL del padre
          // (los trib intermedios arrastraban la raíz vieja en la etiqueta, orig. usuario).
          if (target.tipo === 'tributario') {
            relabelTribChain(engine.ramales, target.id, (suffix) =>
              allocTributaryNumber(engine, suffix),
            );
          }
          if (!target.diametro) {
            let inherited = '';
            for (const o of engine.ramales) {
              if (o.id === target.id || o.net !== target.net) continue;
              if (!o.pts || o.pts.length < 2 || !o.diametro) continue;
              const d = ramalDischargeEnd(o);
              if (!d) continue;
              if (
                distToPolyline(d, mergedPts) < 2.0 &&
                ramalContinuesPast(
                  { net: target.net, pts: mergedPts, _tribReversed: target._tribReversed },
                  d,
                  2.0,
                )
              )
                inherited = maxDiametroLabel(inherited, o.diametro);
            }
            if (!inherited) {
              const defD = (engine._ramalDefaults || { diametro: '' }).diametro || '';
              if (defD) inherited = defD;
            }
            if (inherited) target.diametro = inherited;
          }
          /* Validación tras fusionar: en rci basta el QUIEBRE de la unión legal (ya
           * acomodado a 0/45/90 arriba) — los segmentos interiores del entrante venían
           * de su propio camino (guía/dibujo) y revalidarlos enteros revertía la fusión
           * con «Ángulo no recomendado» por desviaciones previas de pocos grados
           * (orig. usuario 2026-12-10). El resto de redes conserva el chequeo completo. */
          const quiebreLegal = (() => {
            if (!(junctionIdx > 0 && junctionIdx < mergedPts.length - 1)) return false;
            const [qx1, qy1] = mergedPts[junctionIdx - 1];
            const [qx2, qy2] = mergedPts[junctionIdx];
            const [qx3, qy3] = mergedPts[junctionIdx + 1];
            const l1 = Math.hypot(qx2 - qx1, qy2 - qy1);
            const l2 = Math.hypot(qx3 - qx2, qy3 - qy2);
            if (l1 < 0.1 || l2 < 0.1) return true;
            const cos = ((qx2 - qx1) * (qx3 - qx2) + (qy2 - qy1) * (qy3 - qy2)) / (l1 * l2);
            const turn = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
            return [0, 45, 90, 180].some((leg) => Math.abs(turn - leg) <= 0.5);
          })();
          const angulosOk =
            target.esCanalId ||
            checkRamalAnglesExcludingConnections(engine, target) ||
            (esRci && quiebreLegal);
          if (!angulosOk) {
            // revertir TODO el estado de target
            target.pts = snap.pts;
            target.totalL = snap.totalL;
            target.accMed = snap.accMed;
            target.accesorioInicio = snap.accesorioInicio;
            target.accesorioFin = snap.accesorioFin;
            target.diametroInicio = snap.diametroInicio;
            target.diametroFin = snap.diametroFin;
            target.aparatoInicio = snap.aparatoInicio;
            target.aparatoFin = snap.aparatoFin;
            target.sifonLabelIni = snap.sifonLabelIni;
            target.sifonLabelFin = snap.sifonLabelFin;
            target.extremosEtiquetas = snap.extremosEtiquetas;
            target.diametro = snap.diametro;
            target.labelX = snap.labelX;
            target.labelY = snap.labelY;
            target.labelAngle = snap.labelAngle;
            engine.triggerAlert(
              'Ángulo no recomendado',
              target.net === 'san' || target.net === 'll'
                ? 'Las redes sanitarias y de lluvias solo permiten ángulos de 0° y 45°. Usar línea guía para ajustar ángulo.'
                : 'Esta red debe diseñarse con ángulos de 45° o 90°. Usar línea guía para ajustar ángulo.',
            );
            // no mergear, seguir con creación normal (caerá al flujo normal abajo)
          } else {
            if (engine.activeRamal === activo) engine.activeRamal = null;
            engine.selId = target.id;
            engine._emitSelect(target);
            engine._emitStatus(_statusMsg(engine));
            return true;
          }
        }
      }
    }
  }
  return false;
}

/** Wrapper con el try/catch del caller original: cualquier excepción cae a creación normal. */
export function mergeExtensionPorExtremoConFallback(
  engine: IPlanoEngineCore,
  activo?: PlanoActiveRamal,
): boolean {
  try {
    return tryMergeExtensionPorExtremo(engine, activo);
  } catch (e) {
    devError('finishRamal merge-extremo:', e);
    return false;
  }
}
