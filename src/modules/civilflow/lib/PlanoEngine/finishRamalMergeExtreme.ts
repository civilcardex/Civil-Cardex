// Continuación de ramal por LLEGADA a extremo (merge): si un ramal nuevo aterriza
// exactamente en el extremo de otro (misma red), extiende el existente en vez de crear
// uno separado — el quiebre queda como vértice interior y el codo 45/90 se dibuja solo.
// Contrato: true = merge consumido (el caller termina); false/excepción = crear normal.
import type { PlanoActiveRamal, PlanoRamal, IPlanoEngineCore } from './PlanoState.ts';
import { allocTributaryNumber, relabelTribChain } from './PlanoState.ts';
import { devError } from '../../../../utils/devError.ts';
import { angleAtHalfLength } from './drawingAngles.ts';
import { _statusMsg, calculateRamalLength } from './ramalMeasure.ts';
import { checkRamalAnglesExcludingConnections } from './junctionAutoSplit.ts';
import {
  _midpoint,
  maxDiametroLabel,
  ramalDischargeEnd,
  ramalContinuesPast,
} from './drawingUtils.ts';
import { distToPolyline } from '../shared/geometry';
import { evaluarElegibilidadUnionExtremo } from './mergeExtremeEligibility.ts';
import { construirUnionExtremo } from './mergeExtremeOrientation.ts';
import { bajanteEnPunto } from '../../utils/bajanteLocal.ts';

/** Prolonga un ramal por una punta compatible para conservar su identidad: mueve el accesorio
 *  de extremo a accesorio intermedio (accMed), hereda diámetro solo de alimentadores y revierte todo si el ángulo no valida.
 *  Ej: ramal rci (Red Contra Incendio) RRCI1 [[0,0],[100,0]] + entrante [[100,0],[140,0]] → [[0,0],[100,0],[140,0]] y true. */
export function tryMergeExtensionPorExtremo(
  engine: IPlanoEngineCore,
  activo = engine.activeRamal,
  extremoEditado?: 'inicio' | 'fin',
): boolean {
  if (!activo) return false;
  const incomingPts = activo.pts;
  // rci: la llegada a un EXTREMO ajeno SÍ fusiona como continuación, igual que en AF
  // (ped. usuario 2026-12-09: «debe ser la continuación del primero», con el quiebre
  // acomodado a 90°) — aunque el otro extremo apoye en otra red (la continuación termina
  // en tee sobre ella). Al editar se exige que la punta destino esté libre.
  if (incomingPts.length >= 2 && !activo.id) {
    // Elegibilidad pura (mergeExtremeEligibility): lee la geometría original y devuelve
    // el candidato admisible con su punta/orientación, sin aplicar nada. Si una punta
    // entrante cae sobre un bajante devuelve null — dejar crear el ramal separado que
    // conecta al bajante (laterales del Y doble, no una continuación).
    const elegibilidad = evaluarElegibilidadUnionExtremo({
      ramales: engine.ramales,
      bajantes: engine.bajantes,
      ptsEntrantes: incomingPts,
      redEntrante: activo.net,
      tipoEntrante: activo.tipo,
      totalLEntrante: activo.totalL,
      extremoEditado,
      zoom: engine.zoom,
      piso: String(engine.nivelActual?.n ?? ''),
      enBajante: (p) => bajanteEnPunto(engine, p, { net: activo.net }),
    });
    const esRci = elegibilidad.esRci;
    if (elegibilidad.candidato) {
      const target = elegibilidad.candidato.ramalAnfitrion;
      const mode = elegibilidad.candidato.modo;
      const destinoLibre = elegibilidad.candidato.destinoLibre;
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
        // Orientación y mapa de accesorios puros (mergeExtremeOrientation): construye
        // el trazado fusionado sin tocar el motor; aquí solo se APLICA el plan al
        // superviviente, junto con el chequeo angular y la restauración de abajo.
        const plan = construirUnionExtremo({
          modo: mode,
          ptsEntrantes: incomingPts,
          ptsAnfitrion: snap.pts,
          accMedAnfitrion: target.accMed,
          accesorioInicioAnfitrion: target.accesorioInicio,
          accesorioFinAnfitrion: target.accesorioFin,
          entrante: activo as PlanoRamal,
          esRci,
        });
        if (plan) {
          const mergedPts = plan.mergedPts;
          const junctionIdx = plan.junctionIdx;
          // Aplicar el plan: primero limpiar el extremo del anfitrión que se interioriza
          // (su accesorio ya viajó al mapa), después transferir el extremo lejano.
          if (plan.limpiarLado === 'fin') {
            target.accesorioFin = '';
            target.diametroFin = '';
          } else if (plan.limpiarLado === 'ini') {
            target.accesorioInicio = '';
            target.diametroInicio = '';
          }
          const lejano = plan.extremoLejano;
          if (lejano.lado === 'fin') {
            if (lejano.accesorio != null) target.accesorioFin = lejano.accesorio;
            if (lejano.diametro != null) target.diametroFin = lejano.diametro;
            if (lejano.aparato != null) target.aparatoFin = lejano.aparato;
            if (lejano.sifon != null) target.sifonLabelFin = lejano.sifon;
            if (lejano.etiqueta)
              target.extremosEtiquetas = {
                ...(target.extremosEtiquetas || {}),
                fin: lejano.etiqueta,
              };
          } else {
            if (lejano.accesorio != null) target.accesorioInicio = lejano.accesorio;
            if (lejano.diametro != null) target.diametroInicio = lejano.diametro;
            if (lejano.aparato != null) target.aparatoInicio = lejano.aparato;
            if (lejano.sifon != null) target.sifonLabelIni = lejano.sifon;
            if (lejano.etiqueta)
              target.extremosEtiquetas = {
                ...(target.extremosEtiquetas || {}),
                ini: lejano.etiqueta,
              };
          }
          const newAccMed = plan.accMedNuevo;
          target.accMed = newAccMed;
          /* rci con quiebre: estampar el codo en el vértice de unión para que el arco se
           * dibuje y cuente (sin pisar un accesorio ya movido ahí, p. ej. un rociador; y
           * sin destino libre hay 3 brazos: el símbolo es la tee, no el codo). */
          if (esRci && plan.objetivoBend >= 45 && destinoLibre) {
            const claveJ = `accMed${junctionIdx}`;
            if (!newAccMed[claveJ])
              newAccMed[claveJ] = plan.objetivoBend >= 90 ? 'codo90rc' : 'codo45rc';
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
  extremoEditado?: 'inicio' | 'fin',
): boolean {
  try {
    return tryMergeExtensionPorExtremo(engine, activo, extremoEditado);
  } catch (e) {
    devError('finishRamal merge-extremo:', e);
    return false;
  }
}

/** Une una punta ya dibujada a otra libre. Por ejemplo, la vertical desde una tee
 * termina en un codo y conserva el rociador de la horizontal. */
export function fusionarPuntaRci(
  engine: IPlanoEngineCore,
  ramal: PlanoRamal,
  extremo: 'inicio' | 'fin',
): PlanoRamal | undefined {
  const indice = engine.ramales.indexOf(ramal);
  if (indice < 0) return;
  engine.ramales.splice(indice, 1);
  if (!mergeExtensionPorExtremoConFallback(engine, { ...ramal, id: '' }, extremo)) {
    engine.ramales.splice(indice, 0, ramal);
    return;
  }
  const destino = engine.ramales.find((r) => r.id === engine.selId)!;
  for (const r of engine.ramales) {
    if (!r.mergesFrom) continue;
    if (r.mergesFrom[0] === ramal.id) r.mergesFrom[0] = destino.id;
    if (r.mergesFrom[1] === ramal.id) r.mergesFrom[1] = destino.id;
  }
  return destino;
}
