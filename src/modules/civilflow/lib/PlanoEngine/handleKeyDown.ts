/** Atajos de teclado del visor. Regla: si el foco está en un campo de texto, las teclas son del
 *  campo; Ctrl+Z/Y (deshacer/rehacer) funcionan siempre, incluso con el foco en un desplegable. */
import type { IPlanoEngineCore } from './PlanoState.ts';
import { commitOpenGuide, eraseRamalAt } from './PlanoEngineDrawing.ts';
import { commitCanalAncho } from './drawingCreations.ts';

/** Lo que hace cada tecla sobre el dibujo: cambiar de herramienta, terminar o cancelar el trazo
 *  en curso (Enter/Esc) y borrar lo seleccionado (Supr/Backspace). */
export function handleKeyDown(engine: IPlanoEngineCore, e: KeyboardEvent): void {
  const tag = (e.target as HTMLElement).tagName;
  const k = e.key.toLowerCase();
  // Solo lectura (H-03): ninguna tecla muta el dibujo. Escape solo cancela el estado en
  // curso/suelta la selección, igual que hoy, para que el visor no quede atrapado.
  if (engine._soloLectura) {
    if (k === 'escape' && engine.tool === 'sel' && engine.selId) {
      engine.selId = null;
      engine._emitSelect(null);
      engine.render();
      e.preventDefault();
    }
    return;
  }
  // Congelado (cambio de piso en vuelo): el motor aún muestra el piso ANTERIOR bajo el id
  // del nuevo — un Ctrl+Z aquí restaura un snapshot cross-piso, enciende _dirty y el
  // autosave lo persiste como fotocopia del piso entrante. Teclas que solo cambian de
  // herramienta no mutan geometría y siguen vivas (el touch ya pasa por _onDownHandler,
  // que sí respeta _frozen).
  if (
    engine._frozen &&
    ((e.ctrlKey && (k === 'z' || k === 'y')) ||
      k === 'enter' ||
      k === 'escape' ||
      k === 'delete' ||
      k === 'backspace')
  )
    return;
  // Ctrl+Z/Ctrl+Y funcionan AUNQUE el foco haya quedado en un <select> (p. ej. el selector de
  // aparato del menú contextual, que no hace blur al elegir): un select no edita texto y el
  // undo debe llegar siempre. En INPUT/TEXTAREA Ctrl+Z es el deshacer nativo del texto.
  if (e.ctrlKey && (k === 'z' || k === 'y') && tag !== 'INPUT' && tag !== 'TEXTAREA') {
    if (k === 'z' && e.shiftKey) engine.redoLast();
    else if (k === 'z') engine.undoLast();
    else engine.redoLast();
    e.preventDefault();
    return;
  }
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (e.ctrlKey && k === 's') {
    e.preventDefault();
    return;
  }
  /* Tecla → herramienta directa (las que no necesitan condición): igual que TOOL_DOWN en
   * planoToolDispatch. Las teclas con lógica de red (j/l/b/m) y de gesto (space/enter/…)
   * quedan en la escalera de abajo. */
  const KEY_TOOL: Record<string, Parameters<IPlanoEngineCore['setTool']>[0]> = {
    s: 'sel',
    d: 'dim',
    u: 'guide',
    w: 'muro',
    a: 'area',
    e: 'erase',
    x: 'delm',
    k: 'segdel',
  };
  if (KEY_TOOL[k]) {
    engine.setTool(KEY_TOOL[k]);
    e.preventDefault();
  } else if (k === 'j') {
    // 'J' → Caja de recolección (CAN en san, CALL en ll); en rci (Red Contra Incendio) suelta
    // el GABINETE (GABn) — la misma tecla "caja" según la red. ('X' ya es "borrar montante".)
    if (['san', 'll'].includes(engine.activeNet)) {
      engine.setTool('caja');
      e.preventDefault();
    } else if (engine.activeNet === 'rci') {
      engine.setTool('gab');
      e.preventDefault();
    }
  } else if (k === 'l' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    // Con modificadores NO es el atajo: Ctrl+L/Cmd+L es de la barra de direcciones.
    // 'L' → Canal recolectora (de aguas Lluvias) — solo con la red ll activa Y la
    // recolectora encendida, espejo de isToolDisabledForNet('canal') y del guard de
    // drawingCreations. ('C' ya es la herramienta Texto en useKeyboardShortcuts.)
    // Set indefinido = sin restricción activa conocida: habilitar (mismo criterio que
    // useActiveNetsVisibility, cuyo fallback también da true — si no, botón vivo + atajo muerto).
    if (
      engine.activeNet === 'll' &&
      (!engine.activeNetworks || engine.activeNetworks.has('recolectora'))
    ) {
      engine.setTool('canal');
      e.preventDefault();
    }
  } else if (k === 'd') {
    engine.setTool('dim');
    e.preventDefault();
  } else if (k === 'u') {
    // 'G' colisionaba con el atajo mostrado para Snap — U (de "gUía") queda libre.
    engine.setTool('guide');
    e.preventDefault();
  }
  // Bajante solo en san/vent/ll, montante solo en gas/ac/af/rci — misma regla que PdfViewerToolbar.tsx
  // aplica en sus botones (isToolDisabledForNet); duplicada aquí como chequeo plano en vez de
  // importada, porque lib/PlanoEngine no debe depender de components/.
  else if (k === 'b') {
    if (['san', 'vent', 'll'].includes(engine.activeNet)) {
      engine.setTool('baj');
    }
    e.preventDefault();
  } else if (k === 'm') {
    if (['gas', 'ac', 'af', 'rci'].includes(engine.activeNet)) {
      engine.setTool('mon');
    }
    e.preventDefault();
  } else if (k === ' ') {
    engine.setTool(engine.tool === 'pan' ? 'sel' : 'pan');
    e.preventDefault();
  } else if (k === 'enter') {
    if (engine.activeRamal) {
      engine.finishRamal();
      e.preventDefault();
    } else if (engine.activeArea) {
      engine.finishArea();
      e.preventDefault();
    } else if ((engine.tool === 'guide' || engine.tool === 'muro') && engine._guideStart) {
      // Ítem 2: Enter también cierra (commitea) la guía/muro en construcción.
      commitOpenGuide(engine);
      e.preventDefault();
    } else if (engine.tool === 'canal' && engine._canalEje) {
      // Fase de ancho del canal (3er clic): Enter commitea con el ancho bajo el cursor.
      const mp = engine.toPlane(engine.mouseX, engine.mouseY);
      commitCanalAncho(engine, mp.x, mp.y);
      e.preventDefault();
    }
  } else if (k === 'escape') {
    if (engine.activeRamal) {
      engine.cancelRamal();
      e.preventDefault();
    } else if (engine.activeArea) {
      engine.cancelArea();
      e.preventDefault();
    } else if (engine._dimStart) {
      engine._dimStart = null;
      engine.render();
      e.preventDefault();
    } else if (engine._guideStart) {
      // Ítem 2: Esc cierra (commitea) la guía multisegmento en vez de descartarla.
      commitOpenGuide(engine);
      e.preventDefault();
    } else if (engine._canalEje || engine._canalStart) {
      // Doctrina Esc: el canal DESCARTA (a diferencia de la guía, cuyo commit con Esc fue
      // pedido explícito por el usuario — ítem 2). No unificar sin preguntar.
      engine._canalEje = null;
      engine._canalStart = null;
      engine.render();
      e.preventDefault();
    } else {
      if (engine.tool !== 'sel') {
        engine.setTool('sel');
        e.preventDefault();
      } else {
        engine.selId = null;
        engine._emitSelect(null);
        engine.render();
      }
    }
  } else if (k === 'delete' || k === 'backspace') {
    if (!engine.activeRamal && !engine.activeArea) {
      if (engine.multiSel && engine.multiSel.length > 0) {
        // Sin noMerge: los brazos de yee doble ya se protegen por id dentro de
        // deleteSelected (borrado individual sin re-unir) y splitMembersFor los excluye.
        // Con noMerge los splits del tronco causados por los tributarios borrados nunca
        // se re-unían y el ramal principal quedaba partido (orig. usuario).
        engine.deleteSelected(engine.multiSel);
        engine.multiSel = [];
      } else if (engine.selId) {
        const sel = engine.getSelected() as Record<string, unknown> | null;
        const ptsArr = ((sel as { pts?: unknown } | null)?.pts ?? []) as number[][];
        // ÁREAS fuera: con pts pasaban por eraseRamalAt y el borrador recortaba UN VÉRTICE
        // ("se borra la mitad del área") en vez del elemento completo.
        const esArea =
          (sel as { tipo?: string } | null)?.tipo === 'area' ||
          String((sel as { id?: unknown }).id ?? '').startsWith('AR');
        const isRamalLike =
          ptsArr.length >= 2 &&
          !esArea &&
          !String((sel as { id?: unknown }).id ?? '').startsWith('GL');
        if (isRamalLike) {
          const sp = engine._selPointCvs;
          const cv =
            sp && (sp.x !== 0 || sp.y !== 0)
              ? { x: sp.x, y: sp.y }
              : (() => {
                  const mid = ptsArr[0];
                  return engine.toCvs(mid[0], mid[1]);
                })();
          eraseRamalAt(engine, sel as never, cv.x, cv.y);
        } else {
          engine.deleteSelected();
        }
      }
      e.preventDefault();
    }
  }
}
