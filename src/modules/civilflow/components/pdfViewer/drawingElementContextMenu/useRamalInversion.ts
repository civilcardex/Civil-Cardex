import { loadFromStorage } from '../../../services/storageService.ts';
import { APARATOS_BY_TRAMO_KEY } from '../../../constants/storage-keys.ts';
import { evaluateInvertPostFlip, ucInfoFromRecords } from './invertFlowDecision.ts';
import { moveAllAparatoCounts } from '../../../utils/syncExtremeAccessory.ts';
import { writeHydroDrawingSync } from '../../../utils/drawingSync.ts';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoElement, PlanoRamal } from '../../../lib/PlanoEngine/PlanoState.ts';
import type { PlanItem } from '../../../context/PlansContext.tsx';
import type { ContextMenuState } from './context.ts';

/** Decisión y ejecución de la inversión de dirección de un ramal (con traslado de UC
 *  (Unidades de Consumo) si hay destino): una sola decisión en doInvert, sin confirmar al desmontar.
 *  Ej: invertir RAF1 con carga abre el modal de traslado antes de aplicar el doble giro. */
export function useRamalInversion({
  engineRef,
  selElement,
  setSelElement,
  setContextMenuState,
  planosCtx,
}: {
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  selElement: PlanoElement | null;
  setSelElement: (el: PlanoElement | null) => void;
  setContextMenuState: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  planosCtx: { plans: PlanItem[] };
}) {
  // F1: al invertir la dirección de un ramal interconectado (af/ac/gas, no tributario) con UC
  // asignadas y al menos un vecino directo, el usuario elige a qué ramal de la conexión se
  // mueven las unidades de consumo. Sin UC o sin vecinos → toggle directo sin modal.
  const readUcInfo = (ramal: PlanoRamal): { planId: string | number | null; total: number } => {
    const all =
      loadFromStorage<Record<string, Record<string, number>>>(APARATOS_BY_TRAMO_KEY, {}) || {};
    // SOLO el piso cargado: los ids de ramal se repiten entre pisos — contar el registro de
    // OTRO plano hacía saltar el modal "Cambio de dirección de flujo" sin UC asignada en el
    // trazo actual (orig. usuario: si y solo si EL trazo tiene UC).
    const planId = String(engineRef.current?._loadedPlanId ?? '');
    return ucInfoFromRecords(all, ramal.net, ramal.id, planId);
  };

  const doInvert = (ramal: PlanoRamal, targetId: string | null) => {
    const eng = engineRef.current;
    if (!eng) return;
    // Sin objetivo (toggle directo sin modal): se mantiene el toggle de _tribReversed sobre el
    // ramal del menú con validación de unión, como antes.
    // Ítem 1: validaciones que escriben y revierten no dejan snapshots muertos (una acción = un snapshot).
    if (!targetId) {
      eng.pauseHistory();
      const val = !ramal._tribReversed;
      eng.updateElementById(ramal.id, { _tribReversed: val });
      // Validación sobre el estado ya invertido: con tributario en la unión la regla se
      // endurece (ver junctionRespectsTributarioDirection). Ítem 2 (rev 5): aparato inválido
      // PRIMERO que conexión sin salida; sin entrante es solo aviso, el flip SE APLICA.
      const ev = evaluateInvertPostFlip(
        eng.ramales,
        eng.bajantes,
        ramal.id,
        null,
        ramal.net,
        eng.nivelActual?.label,
      );
      if (ev.apparatusInvalid) {
        eng.updateElementById(ramal.id, { _tribReversed: !val });
        setContextMenuState(null);
        eng.triggerAlert(
          'Aparato en extremo inválido',
          'Al invertir la dirección del flujo, el aparato asignado queda en contra del flujo o en un extremo conectado a la red. Quita o reasigna el aparato antes de invertir la dirección.',
        );
        eng.render();
        eng.resumeHistory();
        return;
      }
      if (ev.noOutlet) {
        eng.updateElementById(ramal.id, { _tribReversed: !val });
        setContextMenuState(null);
        eng.triggerAlert(
          'Conexión sin salida',
          'Toda conexión en esta red debe tener al menos un ramal con dirección de flujo saliendo de ella.',
        );
        eng.render();
        eng.resumeHistory();
        return;
      }
      // Coherencia hidráulica SEPARADA de la decisión (orig. usuario: las flechas de los
      // aparatos apuntan a sus extremos y el flip no debe bloquearse por eso) — aviso de
      // estado, el flip SE APLICA.
      if (ev.warnNoIncoming) {
        eng._emitStatus('T sin ramal entrante — revisa las direcciones de flujo.');
      }
      if (selElement?.id === ramal.id) {
        setSelElement({ ...selElement, _tribReversed: val });
      }
      eng.render();
      eng.resumeHistory();
      eng._markDirty();
      setContextMenuState(null);
      return;
    }
    // Con objetivo (confirmado en el modal "Cambio de dirección de flujo"): DOBLE cambio de
    // dirección — se invierten el ramal del menú (A) Y el ramal elegido en el modal (B). Es el
    // pivote de la conexión: en la unión compartida uno queda como entrada y el otro como
    // salida (1-entrada/1-salida), y las UC de A se cargan a B.
    const aFresh = eng.ramales.find((x) => x.id === ramal.id) || ramal;
    const target = eng.ramales.find((x) => x.id === targetId);
    if (!target) return;
    // Para af/ac/gas la dirección EFECTIVA (flecha renderRamales.ts:993/1243 Y validaciones
    // junctionHasOutgoingFlow/junctionRespectsTributarioDirection) es
    // `_tribReversed ? pts[last] : pts[0]` — un XOR. Combinar flipRamalFlow (pts.reverse) con
    // toggle del flag se CANCELA: flecha y validación no cambian. La inversión real de estas
    // redes es SOLO el toggle del flag.
    aFresh._tribReversed = !aFresh._tribReversed;
    target._tribReversed = !target._tribReversed;
    // Validar el estado REAL tras el doble cambio, en los extremos de AMBOS ramales — si solo
    // se volteara B, la unión compartida quedaría con dos entradas (A entraba + B ahora entra)
    // y 0 salidas y la alerta saldría siempre; con el pivote ambas quedan 1-entrada/1-salida.
    // Tributario bloqueado y aparato inválido (ítem 2 rev 5) deshacen AMBOS toggles; el
    // aparato se evalúa PRIMERO que la conexión sin salida. Sin entrante es solo aviso.
    const ev = evaluateInvertPostFlip(
      eng.ramales,
      eng.bajantes,
      aFresh.id,
      target.id,
      target.net,
      eng.nivelActual?.label,
    );
    if (ev.tributaryBlocked) {
      aFresh._tribReversed = !aFresh._tribReversed;
      target._tribReversed = !target._tribReversed;
      setContextMenuState(null);
      eng.triggerAlert(
        'Dirección de flujo inconsistente',
        'Un ramal tributario tiene dirección de flujo fija (cola siempre hacia la unión) y no se puede invertir. Elige otro ramal de la conexión.',
      );
      return;
    }
    if (ev.apparatusInvalid) {
      aFresh._tribReversed = !aFresh._tribReversed;
      target._tribReversed = !target._tribReversed;
      setContextMenuState(null);
      eng.triggerAlert(
        'Aparato en extremo inválido',
        'Al invertir la dirección de flujo, uno de los ramales quedaría con su aparato en contra del flujo o en un extremo conectado a la red. Quita o reasigna el aparato antes de invertir.',
      );
      eng.render();
      return;
    }
    if (ev.noOutlet) {
      aFresh._tribReversed = !aFresh._tribReversed;
      target._tribReversed = !target._tribReversed;
      setContextMenuState(null);
      eng.triggerAlert(
        'Conexión sin salida',
        'Toda conexión en esta red debe tener al menos un ramal con dirección de flujo saliendo de ella.',
      );
      eng.render();
      return;
    }
    // Mismo criterio: coherencia hidráulica como aviso — la conversión SE APLICA.
    if (ev.warnNoIncoming) {
      eng._emitStatus('T sin ramal entrante — revisa las direcciones de flujo.');
    }
    if (selElement?.id === aFresh.id) {
      setSelElement({ ...selElement, _tribReversed: aFresh._tribReversed });
    }
    const ucInfo = readUcInfo(ramal);
    if (ucInfo.planId != null) {
      moveAllAparatoCounts(ramal.net, ramal.id, targetId, ucInfo.planId);
      writeHydroDrawingSync(planosCtx?.plans || []);
    }
    if (selElement?.id === target.id) {
      setSelElement({ ...selElement, ...target });
    }
    eng.render();
    eng._markDirty();
    setContextMenuState(null);
  };

  return { doInvert, readUcInfo };
}
