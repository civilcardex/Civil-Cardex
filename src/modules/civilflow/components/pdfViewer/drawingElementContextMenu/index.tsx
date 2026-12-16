/** Raíz del menú contextual del visor (clic derecho sobre cualquier elemento): enruta al menú del tipo (ramal, bajante, guía, área, canal...)
 *  dentro de un panel posicionado, y hospeda el modal de mover UC (Unidades de Consumo).
 *  Ej: invertir un ramal con carga abre el modal para reubicarla antes de confirmar. */
import { memo, useEffect, useRef, useState } from 'react';
import UcMoveModal, { type UcMoveModalState } from '../UcMoveModal.tsx';

import type { PlanoElement } from '../../../lib/PlanoEngine/PlanoState.ts';

import {
  DrawingElementContextMenuCtx,
  useDrawingElementContextMenu,
  type SharedMenuProps,
  type ContextMenuState,
  type ProbedElement,
} from './context.ts';
import { useRamalInversion } from './useRamalInversion.ts';
import { ElementMenuSections } from './ElementMenuSections.tsx';

interface DrawingElementContextMenuProps extends SharedMenuProps {
  contextMenuState: ContextMenuState | null;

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

  const { doInvert, readUcInfo } = useRamalInversion({
    engineRef: props.engineRef,
    selElement: props.selElement,
    setSelElement: props.setSelElement,
    setContextMenuState: props.setContextMenuState,
    planosCtx: props.planosCtx,
  });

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
  const isBajanteTipo =
    element.tipo === 'bajante' ||
    element.tipo === 'montante' ||
    element.tipo === 'caja_san' ||
    element.tipo === 'caja_ll' ||
    element.tipo === 'gabinete' ||
    element.id?.startsWith('B');
  // Las líneas guía también llevan `pts` (reutilizado para la detección de clics) pero nunca
  // deben caer en RamalMenu, que asume que existe todo campo exclusivo de PlanoRamal
  // (accesorios por red, diámetro, etc.).
  const isGuide = element.id?.startsWith('GL');
  const hasPts = !!element.pts && !isGuide;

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
        <ElementMenuSections />
      </form>
    </>
  );
}
