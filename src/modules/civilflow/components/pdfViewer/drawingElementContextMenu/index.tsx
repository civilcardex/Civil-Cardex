/** Raíz del menú contextual del visor (clic derecho sobre cualquier elemento): enruta al menú del tipo (ramal, bajante, guía, área, canal...) dentro de un panel posicionado, y hospeda el modal de mover UC (Unidades de Consumo). */
import { memo, useEffect, useRef, useState } from 'react';
import { loadFromStorage } from '../../../services/storageService.ts';
import { APARATOS_BY_TRAMO_KEY } from '../../../constants/storage-keys.ts';
import {
  junctionHasIncomingFlow,
  junctionRespectsTributarioDirection,
} from '../../../utils/flowDirection.ts';
import { aparatoEnExtremoInvalido } from '../../../lib/PlanoEngine/PlanoEngineDrawing.ts';
import { moveAllAparatoCounts } from '../../../utils/syncExtremeAccessory.ts';
import { writeHydroDrawingSync } from '../../../utils/drawingSync.ts';
import UcMoveModal, { type UcMoveModalState } from '../UcMoveModal.tsx';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type {
  PlanoBajante,
  PlanoElement,
  PlanoRamal,
} from '../../../lib/PlanoEngine/PlanoState.ts';
import type { Piso } from '../../../lib/shared/projectTypes.ts';
import type { PlanItem } from '../../../context/PlansContext.tsx';
import type { MaterialItem } from '../../../context/ProjectContext.tsx';
import {
  DrawingElementContextMenuCtx,
  useDrawingElementContextMenu,
  type ContextMenuState,
  type LowerFloorRamales,
  type ProbedElement,
} from './context.ts';
import { BajanteMenu } from './bajanteMenu';
import { BombaAsociarBajantesSection } from './pumpMenu';
import { GabineteMenu } from './cabinetMenu';
import {
  AreaMenu,
  ContadorMenu,
  CalentadorMenu,
  CanalMenu,
  RectFuegoMenu,
  MuroMenu,
} from './otherMenus.tsx';
import { GuideLineMenu } from './guideLineMenu.tsx';
import { RamalMenu } from './ramalMenu';
import { assertNever } from '../../../lib/PlanoEngine/nodeTypes.ts';

interface DrawingElementContextMenuProps {
  contextMenuState: ContextMenuState | null;
  setContextMenuState: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  selectedNivel: number | null;
  pisos: Piso[];
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  selElement: PlanoElement | null;
  setSelElement: (el: PlanoElement | null) => void;
  lowerFloorsRamales: LowerFloorRamales[];
  upperFloorGroup: LowerFloorRamales | null;
  planosCtx: { plans: PlanItem[] };
  mats: Record<string, MaterialItem[]>;
  activeNet: string;
  setDiamSel: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  triggerConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string,
  ) => void;
  /** Pantalla táctil (tablet): si el menú no cabe, scrollea por dentro. */
  tablet?: boolean;
}

export default memo(function DrawingElementContextMenu(props: DrawingElementContextMenuProps) {
  const state = props.contextMenuState;

  // El modal "Cambio de dirección de flujo" vive en el raíz (NO dentro del menú): al abrirlo se
  // cierra el menú contextual y el modal queda portaleado a body — el plano se ve completo, el
  // modal queda centrado y movible (ver UcMoveModal.tsx). Como el raíz puede volver a renderizar
  // con el menú cerrado, el estado y la lógica de confirmación se mantienen aquí, no en RamalMenu.
  const [ucMoveState, setUcMoveState] = useState<UcMoveModalState>({
    isOpen: false,
    sourceLabel: '',
    options: [],
  });
  const closeUcMove = () => setUcMoveState({ isOpen: false, sourceLabel: '', options: [] });

  const openUcMove = (s: UcMoveModalState) => {
    setUcMoveState(s);
    props.setContextMenuState(null);
  };

  // F1: al invertir la dirección de un ramal interconectado (af/ac/gas, no tributario) con UC
  // asignadas y al menos un vecino directo, el usuario elige a qué ramal de la conexión se
  // mueven las unidades de consumo. Sin UC o sin vecinos → toggle directo sin modal.
  const readUcInfo = (ramal: PlanoRamal): { planId: string | number | null; total: number } => {
    const all =
      loadFromStorage<Record<string, Record<string, number>>>(APARATOS_BY_TRAMO_KEY, {}) || {};
    // SOLO el piso cargado: los ids de ramal se repiten entre pisos — contar el registro de
    // OTRO plano hacía saltar el modal "Cambio de dirección de flujo" sin UC asignada en el
    // trazo actual (orig. usuario: si y solo si EL trazo tiene UC).
    const planId = String(props.engineRef.current?._loadedPlanId ?? '');
    if (!planId) return { planId: null, total: 0 };
    const rec = all[`${ramal.net}_${ramal.id}_${planId}`];
    if (!rec) return { planId: null, total: 0 };
    const total = Object.values(rec).reduce((s, n) => s + (n || 0), 0);
    return total > 0 ? { planId, total } : { planId: null, total: 0 };
  };

  const doInvert = (ramal: PlanoRamal, targetId: string | null) => {
    const eng = props.engineRef.current;
    if (!eng) return;
    // Sin objetivo (toggle directo sin modal): se mantiene el toggle de _tribReversed sobre el
    // ramal del menú con validación de unión, como antes.
    // Ítem 1: validaciones que escriben y revierten no dejan snapshots muertos (una acción = un snapshot).
    if (!targetId) {
      eng.pauseHistory();
      const val = !ramal._tribReversed;
      eng.updateElementById(ramal.id, { _tribReversed: val });
      const fresh = eng.ramales.find((x) => x.id === ramal.id);
      // Cuando un tributario participa en la unión de cualquiera de los dos extremos,
      // la regla se endurece a "exactamente 1 entrada" (ver
      // junctionRespectsTributarioDirection) — "al menos 1 salida" no basta ahí, porque
      // el tributario ya aporta su propia salida fija sin importar qué pase con el
      // resto del grupo (existing/downstream podrían quedar los dos como salida o los
      // dos como entrada, y "al menos 1 salida" no lo detectaría).
      const okAtBothEnds = fresh
        ? [fresh.pts[0], fresh.pts[fresh.pts.length - 1]].every((ep) =>
            junctionRespectsTributarioDirection(eng.ramales, ramal.net, ep),
          )
        : true;
      // Ítem 2 (rev 5): con aparato asignado, el toggle deja el aparato en contra del flujo o
      // en un extremo conectado — se deshace y alerta. Se evalúa PRIMERO que la validación de
      // conexión sin salida.
      if (
        fresh &&
        aparatoEnExtremoInvalido(eng.ramales, eng.bajantes, fresh, eng.nivelActual?.label)
      ) {
        eng.updateElementById(ramal.id, { _tribReversed: !val });
        props.setContextMenuState(null);
        eng.triggerAlert(
          'Aparato en extremo inválido',
          'Al invertir la dirección del flujo, el aparato asignado queda en contra del flujo o en un extremo conectado a la red. Quita o reasigna el aparato antes de invertir la dirección.',
        );
        eng.render();
        eng.resumeHistory();
        return;
      }
      if (!okAtBothEnds) {
        eng.updateElementById(ramal.id, { _tribReversed: !val });
        props.setContextMenuState(null);
        eng.triggerAlert(
          'Conexión sin salida',
          'Toda conexión en esta red debe tener al menos un ramal con dirección de flujo saliendo de ella.',
        );
        eng.render();
        eng.resumeHistory();
        return;
      }
      const okIncoming = fresh
        ? [fresh.pts[0], fresh.pts[fresh.pts.length - 1]].every((ep) =>
            junctionHasIncomingFlow(eng.ramales, ramal.net, ep),
          )
        : true;
      // Coherencia hidráulica SEPARADA de la decisión (orig. usuario: las flechas de los
      // aparatos apuntan a sus extremos y el flip no debe bloquearse por eso) — aviso de
      // estado, el flip SE APLICA.
      if (!okIncoming && ['af', 'ac', 'gas'].includes(ramal.net)) {
        eng._emitStatus('T sin ramal entrante — revisa las direcciones de flujo.');
      }
      if (props.selElement?.id === ramal.id) {
        props.setSelElement({ ...props.selElement, _tribReversed: val });
      }
      eng.render();
      eng.resumeHistory();
      eng._markDirty();
      props.setContextMenuState(null);
      return;
    }
    // Con objetivo (confirmado en el modal "Cambio de dirección de flujo"): DOBLE cambio de
    // dirección — se invierten el ramal del menú (A) Y el ramal elegido en el modal (B). Es el
    // pivote de la conexión: en la unión compartida uno queda como entrada y el otro como
    // salida (1-entrada/1-salida), y las UC de A se cargan a B.
    const aFresh = eng.ramales.find((x) => x.id === ramal.id) || ramal;
    const target = eng.ramales.find((x) => x.id === targetId);
    if (!target) return;
    const isTributaryBlocked = (r: PlanoRamal) =>
      r.tipo === 'tributario' && !['af', 'ac', 'gas'].includes(r.net);
    if (isTributaryBlocked(target) || isTributaryBlocked(aFresh)) {
      props.setContextMenuState(null);
      eng.triggerAlert(
        'Dirección de flujo inconsistente',
        'Un ramal tributario tiene dirección de flujo fija (cola siempre hacia la unión) y no se puede invertir. Elige otro ramal de la conexión.',
      );
      return;
    }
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
    const okAtBothEnds = [
      aFresh.pts[0],
      aFresh.pts[aFresh.pts.length - 1],
      target.pts[0],
      target.pts[target.pts.length - 1],
    ].every((ep) => junctionRespectsTributarioDirection(eng.ramales, target.net, ep));
    // Ítem 2 (rev 5): si tras el doble cambio alguno de los dos ramales queda con su aparato
    // en contra del flujo o en un extremo conectado, se deshacen AMBOS toggles y alerta.
    // Se evalúa PRIMERO que la validación de conexión sin salida.
    if (
      aparatoEnExtremoInvalido(eng.ramales, eng.bajantes, aFresh, eng.nivelActual?.label) ||
      aparatoEnExtremoInvalido(eng.ramales, eng.bajantes, target, eng.nivelActual?.label)
    ) {
      aFresh._tribReversed = !aFresh._tribReversed;
      target._tribReversed = !target._tribReversed;
      props.setContextMenuState(null);
      eng.triggerAlert(
        'Aparato en extremo inválido',
        'Al invertir la dirección de flujo, uno de los ramales quedaría con su aparato en contra del flujo o en un extremo conectado a la red. Quita o reasigna el aparato antes de invertir.',
      );
      eng.render();
      return;
    }
    if (!okAtBothEnds) {
      aFresh._tribReversed = !aFresh._tribReversed;
      target._tribReversed = !target._tribReversed;
      props.setContextMenuState(null);
      eng.triggerAlert(
        'Conexión sin salida',
        'Toda conexión en esta red debe tener al menos un ramal con dirección de flujo saliendo de ella.',
      );
      eng.render();
      return;
    }
    const okIncomingBoth = [
      aFresh.pts[0],
      aFresh.pts[aFresh.pts.length - 1],
      target.pts[0],
      target.pts[target.pts.length - 1],
    ].every((ep) => junctionHasIncomingFlow(eng.ramales, target.net, ep));
    // Mismo criterio: coherencia hidráulica como aviso — la conversión SE APLICA.
    if (!okIncomingBoth && ['af', 'ac', 'gas'].includes(target.net)) {
      eng._emitStatus('T sin ramal entrante — revisa las direcciones de flujo.');
    }
    if (props.selElement?.id === aFresh.id) {
      props.setSelElement({ ...props.selElement, _tribReversed: aFresh._tribReversed });
    }
    const ucInfo = readUcInfo(ramal);
    if (ucInfo.planId != null) {
      moveAllAparatoCounts(ramal.net, ramal.id, targetId, ucInfo.planId);
      writeHydroDrawingSync(props.planosCtx?.plans || []);
    }
    if (props.selElement?.id === target.id) {
      props.setSelElement({ ...props.selElement, ...target });
    }
    eng.render();
    eng._markDirty();
    props.setContextMenuState(null);
  };

  // Guard anti-pisado (bug 1a): cuando el menú se abre con clic derecho, `state.element` es el
  // hit fresco del motor y `selElement` puede ser una selección VIEJA del clic izquierdo con el
  // mismo id — sincronizar ahí pisaría el hit con datos anteriores. Se recuerda qué elemento
  // abrió el menú (openHitRef, por identidad de id) y qué selElement existía en ese momento
  // (selAtOpenRef): el sync solo procede si selElement CAMBIÓ después de abrir el menú (mutación
  // del propio menú o nueva selección del mismo elemento), nunca con la selección previa.
  const openHitRef = useRef<{ element: PlanoElement | null; sel: PlanoElement | null } | null>(
    null,
  );

  // Cuando cambia el id del elemento del menú (nuevo clic derecho), se re-ancla el hit y la
  // selección vigente en ese instante.
  useEffect(() => {
    if (openHitRef.current?.element?.id !== state?.element?.id) {
      openHitRef.current = { element: state?.element ?? null, sel: props.selElement };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.element]);

  // Cuando associate (BajanteAsociacion), associateOrigin, o cualquier toggle in-place del menú
  // (bloquear movimiento, invertir dirección de flujo, etc.) actualizan selElement, el menú
  // contextual usa su propia copia del elemento (contextMenuState.element). Sincronizarla para
  // que checkboxes/botones reflejen siempre el valor más reciente. Antes el arreglo de
  // dependencias solo miraba el `id` de cada lado — un toggle que cambia un campo (ej.
  // `bloqueado`) sin cambiar el id nunca volvía a disparar este efecto, así que
  // contextMenuState.element se quedaba con el valor viejo y el checkbox no se actualizaba en
  // vivo aunque el motor y `selElement` sí lo hicieran. Ahora se compara la referencia completa
  // de `selElement`, no solo su id — y se exige que `selElement` sea posterior a la apertura
  // del menú (ver openHitRef arriba).
  useEffect(() => {
    const selId = (props.selElement as { id?: string } | null)?.id;
    const ctxId = state?.element?.id;
    if (
      selId &&
      ctxId &&
      selId === ctxId &&
      props.selElement !== state?.element &&
      props.selElement !== openHitRef.current?.sel
    ) {
      props.setContextMenuState((prev) =>
        prev ? { ...prev, element: props.selElement as never } : null,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.selElement, state?.element]);

  const ucMoveModal = (
    <UcMoveModal
      state={ucMoveState}
      onConfirm={(targetId) => {
        const eng = props.engineRef.current;
        const ramal = eng?.ramales.find((r) => r.id === ucMoveState.ramalId);
        if (ramal) doInvert(ramal, targetId);
        closeUcMove();
      }}
      onCancel={closeUcMove}
    />
  );

  // El modal se renderiza TAMBIÉN con el menú cerrado — es el caso normal cuando el usuario lo
  // abrió (openUcMove cierra el menú inmediatamente).
  if (!state || !state.visible) return ucMoveModal;

  const ctxValue = {
    contextMenuState: state,
    setContextMenuState: props.setContextMenuState,
    element: state.element,
    selectedNivel: props.selectedNivel,
    pisos: props.pisos,
    engineRef: props.engineRef,
    selElement: props.selElement,
    setSelElement: props.setSelElement,
    lowerFloorsRamales: props.lowerFloorsRamales,
    upperFloorGroup: props.upperFloorGroup,
    planosCtx: props.planosCtx,
    mats: props.mats,
    activeNet: props.activeNet,
    setDiamSel: props.setDiamSel,
    triggerConfirm: props.triggerConfirm,
    openUcMove,
    doInvert,
    readUcInfo,
    tablet: !!props.tablet,
  };

  return (
    <>
      <DrawingElementContextMenuCtx.Provider value={ctxValue}>
        <DrawingElementContextMenuInner />
      </DrawingElementContextMenuCtx.Provider>
      {ucMoveModal}
    </>
  );
});

function DrawingElementContextMenuInner() {
  const ctx = useDrawingElementContextMenu();
  const { contextMenuState, setContextMenuState, tablet } = ctx;
  const menuRef = useRef<HTMLFormElement>(null);
  const opener = contextMenuState?.opener;
  useEffect(() => {
    if (!opener) return;
    const menu = menuRef.current;
    menu?.focus();
    return () => {
      if (
        opener.isConnected &&
        (!document.activeElement ||
          document.activeElement === document.body ||
          menu?.contains(document.activeElement))
      )
        opener.focus();
    };
  }, [opener]);
  const [adjustedPos, setAdjustedPos] = useState({
    x: contextMenuState?.x || 0,
    y: contextMenuState?.y || 0,
  });

  useEffect(() => {
    const el = menuRef.current;
    if (!el || !contextMenuState) return;
    const parentEl = el.offsetParent;
    if (!parentEl) return;
    const parentRect = parentEl.getBoundingClientRect();
    /* Tablet: si el menú no cabe, scrollea por dentro en vez de cortarse — el alto máximo va
     * contra el contenedor real (no la ventana) y se fija ANTES de medir, para que el ajuste de
     * posición abajo trabaje con la altura ya limitada. */
    if (tablet) el.style.maxHeight = `${Math.max(160, parentRect.height - 20)}px`;
    const menuRect = el.getBoundingClientRect();

    let newX = contextMenuState.x - parentRect.left;
    let newY = contextMenuState.y - parentRect.top;

    if (contextMenuState.x + menuRect.width + 10 > window.innerWidth) {
      newX = newX - menuRect.width - 5;
    } else {
      newX = newX + 5;
    }

    if (contextMenuState.y + menuRect.height + 10 > window.innerHeight) {
      newY = newY - menuRect.height - 5;
    } else {
      newY = newY + 5;
    }

    if (newX < 10) newX = 10;
    if (newY < 10) newY = 10;
    if (newX + menuRect.width > parentRect.width - 10) {
      newX = parentRect.width - menuRect.width - 10;
    }
    if (newY + menuRect.height > parentRect.height - 10) {
      newY = parentRect.height - menuRect.height - 10;
    }

    setAdjustedPos({ x: newX, y: newY });
  }, [contextMenuState, tablet]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenuState(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setContextMenuState]);

  const element = contextMenuState.element as ProbedElement;
  // Las BOMBAS no tienen menú contextual (orig. usuario): toda su gestión se hace desde la
  // caja que las originó ("Bomba asociada") y desde el bajante asociado.
  // BOMBA (orig. usuario): menú propio con la lista de bajantes del piso superior a asociar —
  // la creación/solo-lectura sigue en la caja que la originó.
  const isBombaMenu = element.tipo === 'bomba';
  const isBajanteTipo =
    element.tipo === 'bajante' ||
    element.tipo === 'montante' ||
    element.tipo === 'caja_san' ||
    element.tipo === 'caja_ll' ||
    element.tipo === 'gabinete' ||
    element.id?.startsWith('B');
  const isArea = element.id?.startsWith('AR');
  // Las líneas guía también llevan `pts` (reutilizado para la detección de clics) pero nunca
  // deben caer en RamalMenu, que asume que existe todo campo exclusivo de PlanoRamal
  // (accesorios por red, diámetro, etc.).
  const isGuide = element.id?.startsWith('GL');
  const hasPts = !!element.pts && !isGuide;
  const tipo = element.tipo;
  // Menú por tipo de nodo puntual (cola de la cadena de enrutado): switch exhaustivo —
  // si mañana aparece una variante nueva, el compilador obliga a decidir su menú aquí.
  const menuPorTipoNodo = () => {
    switch (tipo) {
      case 'contador':
        return <ContadorMenu />;
      case 'calentador':
        return <CalentadorMenu />;
      case 'canal':
        return <CanalMenu />;
      case 'bajante':
      case 'montante':
      case 'caja_san':
      case 'caja_ll':
      case 'gabinete':
      case 'bomba':
      case 'red_publica':
      case 'ramal':
      case 'tributario':
      case undefined:
        return null;
      default:
        return assertNever(tipo);
    }
  };

  return (
    <>
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 100,
        }}
        onClick={() => ctx.setContextMenuState(null)}
        onContextMenu={(e) => e.preventDefault()}
      />
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <form
        ref={menuRef}
        tabIndex={-1}
        aria-label="Menú contextual de elemento"
        onSubmit={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === 'Tab') {
            const focusable = e.currentTarget.querySelectorAll(
              'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
            );
            if (focusable.length === 0) return;
            const first = focusable[0] as HTMLElement;
            const last = focusable[focusable.length - 1] as HTMLElement;
            if (e.shiftKey) {
              if (document.activeElement === first) {
                last.focus();
                e.preventDefault();
              }
            } else {
              if (document.activeElement === last) {
                first.focus();
                e.preventDefault();
              }
            }
          }
        }}
        style={{
          left: adjustedPos.x,
          top: adjustedPos.y,
        }}
        className={`${isBajanteTipo && !hasPts ? 'dcm-panel dcm-panel-bajante' : 'dcm-panel'}${
          tablet ? ' dcm-panel-scroll' : ''
        }`}
        onContextMenu={(e) => e.preventDefault()}
      >
        {isBombaMenu ? (
          <BombaAsociarBajantesSection
            engineRef={ctx.engineRef}
            plans={ctx.planosCtx?.plans || []}
            bomba={element as unknown as PlanoBajante}
            triggerConfirm={ctx.triggerConfirm}
            onChanged={() =>
              setContextMenuState((prev) =>
                prev ? { ...prev, element: { ...prev.element } } : null,
              )
            }
          />
        ) : tipo === 'gabinete' ? (
          /* Gabinete GABn (ped. usuario): menú mínimo SOLO con "Ramales asociados" — antes
           * del isBajanteTipo (gabinete es un bajante, caería en el menú completo). */
          <GabineteMenu />
        ) : isBajanteTipo && !hasPts ? (
          <BajanteMenu />
        ) : isArea && (element as { net?: string }).net === 'rci' ? (
          /* Área de la red rci (ped. usuario): SOLO la sección rectángulo de fuego. */
          <RectFuegoMenu />
        ) : isArea ? (
          <AreaMenu />
        ) : isGuide && (element as { esMuro?: boolean }).esMuro ? (
          /* MURO (guía esMuro): menú reducido — solo «Quitar muro» (ped. usuario). */
          <MuroMenu />
        ) : isGuide ? (
          <GuideLineMenu />
        ) : hasPts ? (
          <RamalMenu />
        ) : (
          menuPorTipoNodo()
        )}
      </form>
    </>
  );
}
