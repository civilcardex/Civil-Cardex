import type { IPlanoEngineCore } from './PlanoState.ts';
import { detectAccesorioTrigger } from './junctionAccessoryChoice.ts';
import { ramalFlowDirectionCheck } from './drawingFlow.ts';
import { autoSplitJunctionAndSumFlow, puntoEnCaja } from './junctionAutoSplit.ts';
import { _statusMsg, calculateRamalLength } from './ramalMeasure.ts';
import { mergeExtensionPorExtremoConFallback } from './finishRamalMergeExtreme.ts';
import { prepararRamalNuevo } from './finishRamalDraft.ts';
import { validarYUnirRamal } from './finishRamalValidation.ts';
import { completarConexionesRamal } from './finishRamalConnections.ts';
import { clasificarUnionesRci } from './intersectionTrim.ts';
import { aplicarUnionesRci } from './rciTeeDecision.ts';
import { cerrarCodosRci } from './rciCornerMerge.ts';

/** Cierra la tubería que venías dibujando: revisa que sea válida, la crea, parte las uniones en T
 *  que toque y la engancha a los bajantes cercanos.
 *  @returns true si el trazado se creó/fusionó/editó; false si se rechazó o no había nada. */
export function finishRamal(engine: IPlanoEngineCore): boolean {
  engine._yeeFlashKey = null;
  if (!engine.activeRamal || engine.activeRamal.pts.length < 1) return false;
  const cantidadAnterior = engine.ramales.length;
  if (engine.activeRamal.pts.length < 2) {
    engine.activeRamal = null;
    engine._emitStatus(_statusMsg(engine));
    engine.render();
    return false;
  }
  if (engine.activeRamal.id) {
    const existing = engine.ramales.find((r) => r.id === engine.activeRamal!.id);
    if (existing) {
      const origPts = existing.pts;
      existing.pts = engine.activeRamal.pts;
      existing.totalL = calculateRamalLength(engine.activeRamal.pts, engine);
      // Ítem 2/5: la edición de un ramal existente también puede crear (o romper) uniones — se
      // valida la dirección de flujo ANTES de autoSplit; si la nueva geometría conecta contra la
      // dirección del ramal principal (o un vent llega a una unión reventilado), se restaura la
      // geometría anterior y se aborta, en vez de dejar el ramal editado con una unión inválida.
      if (existing.net === 'san' || existing.net === 'll' || existing.net === 'vent') {
        const flowErr = ramalFlowDirectionCheck(engine, existing, [], 0.5);
        if (flowErr) {
          engine.triggerAlert('Dirección de flujo incorrecta', flowErr);
          existing.pts = origPts;
          existing.totalL = calculateRamalLength(origPts, engine);
          engine.activeRamal = null;
          engine._markDirty();
          engine.render();
          return false;
        }
      }
      // Conexión bloqueada (ramal sobre tributario): revertir la edición como el caso de flujo
      // de arriba — el retorno llega sin mutaciones del autoSplit en ese extremo.
      if (autoSplitJunctionAndSumFlow(engine, existing)) {
        existing.pts = origPts;
        existing.totalL = calculateRamalLength(origPts, engine);
        engine.activeRamal = null;
        engine._markDirty();
        engine.render();
        return false;
      }
      engine.activeRamal = null;
      engine.selId = existing.id;
      if (!cerrarCodosRci(engine, existing, cantidadAnterior)) engine._emitSelect(existing);
      engine._emitStatus(_statusMsg(engine));
      engine.render();
      engine._markDirty();
      return true;
    }
  }

  // Continuación por LLEGADA a extremo: si un ramal nuevo aterriza exactamente en el
  // extremo de otro ramal existente (misma red), extender ese ramal existente en vez de
  // crear uno nuevo separado — extraído a finishRamalMergeExtremo.ts (try/catch incluido:
  // si el merge lanza por cualquier razón, se cae a la creación normal del ramal; en rci
  // fusiona como continuación igual que en AF (salvo punta destino ocupada: tee).
  const ptsEntrantes = engine.activeRamal.pts;
  if (mergeExtensionPorExtremoConFallback(engine)) {
    /* La continuación puede TERMINAR apoyada en el cuerpo de otro ramal: ese anfitrión
     * debe partirse en la intersección (queda el tramo aguas abajo como ramal propio),
     * igual que en la creación normal (completarConexionesRamal). */
    const extendido = engine.ramales.find((r) => r.id === engine.selId);
    /* Tras fusionar, el tramo fusionado se PARTE en cada lateral que cruza (queda un
     * ramal por tramo y el último pedazo fusionado con el destino), igual que en la
     * creación normal — solo autoSplit no veía los laterales a mitad del trazo
     * (ped. usuario 2026-12-10). */
    if (extendido?.net === 'rci') {
      const uniones = clasificarUnionesRci(
        extendido,
        engine.ramales,
        (p) => puntoEnCaja(engine, p, 'rci'),
        Math.max(0.5, 20 / (engine.zoom || 1)),
      );
      aplicarUnionesRci(engine, extendido, uniones, ptsEntrantes);
      cerrarCodosRci(engine, extendido, cantidadAnterior);
    } else if (extendido) {
      autoSplitJunctionAndSumFlow(engine, extendido);
    }
    engine._markDirty();
    engine.render();
    return true;
  }
  if (!engine.activeRamal) return false;

  const { r, isTrib, canalOrigenId, diametroBornDefault } = prepararRamalNuevo(
    engine,
    engine.activeRamal,
  );
  if (!validarYUnirRamal(engine, r, isTrib, canalOrigenId)) return false;
  if (!completarConexionesRamal(engine, r, canalOrigenId, diametroBornDefault)) return false;

  // Correr _markDirty ANTES de revisar el modal para que autoDetectRamalConnections tenga
  // oportunidad de detectar cualquier unión nueva que el usuario acaba de crear al terminar
  // el ramal.
  engine.activeRamal = null;
  engine.selId = r.id;
  if (!cerrarCodosRci(engine, r, cantidadAnterior)) engine._emitSelect(r);
  engine._emitStatus(_statusMsg(engine));
  // _markDirty ANTES del render: avanza _revFrame para que el índice del frame
  // (planCodoCornerAt, uniones) vea la geometría recién creada. Al revés, el codo estampado
  // justo ahora no se pintaba hasta el siguiente frame (el índice todavía no tenía el ramal).
  engine._markDirty();
  engine.render();

  // AF/AC/gas: detectar codos/tees en cambios de ángulo, cruces perpendiculares y uniones
  // formadas con otro ramal dibujado por separado — compartido con handleDragUp para que un
  // arrastre pueda disparar el mismo modal cuando crea una de estas uniones. Las uniones de
  // san/ll/vent se auto-crean vía calcSanitaryAccessories + renderJunctions — sin modal.
  if ((r.net === 'af' || r.net === 'ac' || r.net === 'gas') && engine.triggerAccesorioModal) {
    const trigger = detectAccesorioTrigger(engine, r.id);
    if (trigger) engine.triggerAccesorioModal(trigger);
  }
  return true;
}

/** Revisa que el trazo nuevo no atraviese otra tubería: en san (Sanitaria) y ll (Lluvias) solo se
 *  permite tocar a 45° (un cruce de frente no es una conexión válida). */
export function checkCrossRamalAngle(
  engine: IPlanoEngineCore,
  pA: number[],
  pB: number[],
  skipId: string,
): boolean {
  for (const r of engine.ramales) {
    if (r.id === skipId || !r.pts || r.pts.length < 2) continue;
    const netId = r.net || engine.activeNet;
    const netActivo = engine.activeRamal?.net ?? engine.activeNet;
    if (
      netId !== netActivo &&
      !(['san', 'vent'].includes(netId) && ['san', 'vent'].includes(netActivo))
    )
      continue;
    // Aterrizar en una caja no es una tee con los trazos vecinos: solo entran a la misma
    // caja, no se conectan entre sí (orig. usuario) — sin validación de ángulo de llegada.
    if (puntoEnCaja(engine, pB, netId)) continue;
    const isSanOrLl = netId === 'san' || netId === 'll';
    const isAfAc = netId === 'af' || netId === 'ac';
    for (let si = 0; si < r.pts.length - 1; si++) {
      const [ax, ay] = r.pts[si],
        [bx, by] = r.pts[si + 1];
      const segLen = Math.hypot(bx - ax, by - ay);
      if (segLen < 0.1) continue;
      const t = ((pB[0] - ax) * (bx - ax) + (pB[1] - ay) * (by - ay)) / (segLen * segLen);
      if (t >= 0 && t <= 1) {
        const projDist = Math.abs((bx - ax) * (ay - pB[1]) - (by - ay) * (ax - pB[0])) / segLen;
        if (projDist < 0.5) {
          const a1 = (Math.atan2(pB[1] - pA[1], pB[0] - pA[0]) * 180) / Math.PI;
          const a2 = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
          let diff = Math.abs(a2 - a1) % 360;
          if (diff > 180) diff = 360 - diff;
          const internalAngle = 180 - diff;
          let isAllowed = false;
          if (isSanOrLl) {
            isAllowed =
              diff <= 46 || diff >= 134 || Math.abs(diff - 45) <= 10 || Math.abs(diff - 135) <= 10;
          } else if (isAfAc) {
            // AF/AC solo forma una tee (90°) en una unión — nada de fusiones estilo yee de 45°,
            // por pedido explícito. Misma tolerancia que usa la detección isTee de
            // renderJunctions.ts.
            isAllowed = Math.abs(internalAngle - 90) <= 15;
          } else {
            isAllowed = internalAngle >= 50;
          }
          if (!isAllowed) {
            engine.triggerAlert(
              'Ángulo no recomendado',
              isSanOrLl
                ? 'Las redes sanitarias y de lluvias solo permiten ángulos de 45°. Usar línea guía para ajustar ángulo.'
                : isAfAc
                  ? 'Las redes de agua caliente o agua fria no permiten uniones de 45° entre trazos. Usar línea guía para ajustar ángulo.'
                  : 'Esta red debe diseñarse con ángulos de 45° o 90°. Usar línea guía para ajustar ángulo.',
            );
            return false;
          }
        }
      }
    }
  }
  return true;
}
