/** Atajos de teclado del visor. Regla: si el foco está en un campo de texto, las teclas son del
 *  campo; Ctrl+Z/Y (deshacer/rehacer) funcionan siempre, incluso con el foco en un desplegable. */
import type { IPlanoEngineCore } from './PlanoState.ts';
import { commitOpenGuide, eraseRamalAt } from './PlanoEngineDrawing.ts';
import { commitCanalAncho } from './drawingCreations.ts';
import { TOOL_DOWN } from './planoToolDispatch.ts';

/** Paso del cursor virtual por teclado (px de canvas); con Shift, 1 px. */
const PASO_CURSOR = 10;
/** Radio de enganche al ancla más cercana (px de canvas). */
const TOL_ANCLA = 12;

/**
 * Mueve el cursor virtual del teclado (H-04): actualiza `mouseX/Y` para que el preview
 * del trazo siga al cursor y reporta el ancla más cercana dentro de la tolerancia.
 * Mover NO engancha (el cursor debe poder alejarse del ancla); colocar (`enganchar`)
 * sí lo lleva exacto al ancla elegida.
 * Ej: `moverCursorTeclado(engine, 10, 0)` desde (0,0) → `{ x: 10, y: 0, ancla: 'MRCI1' }`.
 */
export function moverCursorTeclado(
  engine: IPlanoEngineCore,
  dx: number,
  dy: number,
  enganchar = false,
): { x: number; y: number; ancla: string | null } {
  /* Origen INMUTABLE del paso: las distancias se miden siempre desde aquí. Aplicar el
   * ancla en mitad del barrido movía el punto de medida y elegía mal la mejor ancla. */
  const x0 = (engine.mouseX ?? 0) + dx;
  const y0 = (engine.mouseY ?? 0) + dy;
  let ancla: string | null = null;
  let mejor = TOL_ANCLA;
  let bestX = x0;
  let bestY = y0;
  const hidden = engine._hiddenNets;
  const probar = (px: number, py: number, etiqueta: string) => {
    const c = engine.toCvs(px, py);
    const d = Math.hypot(c.x - x0, c.y - y0);
    if (d < mejor) {
      mejor = d;
      ancla = etiqueta;
      bestX = c.x;
      bestY = c.y;
    }
  };
  for (const b of engine.bajantes) {
    if (b.net && hidden?.has(b.net)) continue;
    probar(b.x, b.y, b.code || b.id);
  }
  for (const r of engine.ramales) {
    if (r.net && hidden?.has(r.net)) continue;
    const pts = r.pts;
    if (!pts || pts.length < 1) continue;
    probar(pts[0][0], pts[0][1], r.label || r.id);
    const ult = pts[pts.length - 1];
    probar(ult[0], ult[1], r.label || r.id);
  }
  const x = enganchar && ancla ? bestX : x0;
  const y = enganchar && ancla ? bestY : y0;
  engine.mouseX = x;
  engine.mouseY = y;
  return { x, y, ancla };
}

/** ¿El blanco de la tecla es un control interactivo (botón, enlace, opción de listbox o
 *  editable)? Ahí Space activa el control y Delete/Backspace son suyas: el motor no los
 *  intercepta. Ej: foco en «Guardar» + Space → clic en Guardar, no cambio a pan. */
function esControlInteractivo(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const t = target as {
    tagName?: string;
    isContentEditable?: boolean;
    closest?: (sel: string) => unknown;
  };
  if (t.tagName === 'BUTTON' || t.tagName === 'A') return true;
  if (t.isContentEditable) return true;
  return !!t.closest?.(
    'button, a, [role="button"], [role="option"], [contenteditable="true"], [contenteditable=""]',
  );
}

/** Lo que hace cada tecla sobre el dibujo: cambiar de herramienta, terminar o cancelar el trazo
 *  en curso (Enter/Esc) y borrar lo seleccionado (Supr/Backspace). */
export function handleKeyDown(engine: IPlanoEngineCore, e: KeyboardEvent): void {
  const tag = (e.target as HTMLElement).tagName;
  const k = e.key.toLowerCase();
  /* Con un diálogo abierto las teclas son del diálogo (Escape lo cierra el navegador,
   * Enter confirma su botón…): el motor no muta el plano por debajo del modal. */
  if (typeof document !== 'undefined' && document.querySelector?.('dialog[open]')) return;
  if (
    e.target &&
    typeof (e.target as HTMLElement).closest === 'function' &&
    (e.target as HTMLElement).closest('dialog[open]')
  )
    return;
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
  /* Space/Delete/Backspace sobre un control interactivo (botón, enlace, opción,
   * editable) son del control: no cambian herramienta ni borran lo seleccionado. */
  if ((k === ' ' || k === 'delete' || k === 'backspace') && esControlInteractivo(e.target)) return;
  /* R-01 (revisión 2026-12-11): el dibujo por teclado solo muta el plano con el foco en el
   * lienzo (o sin foco interactivo). Con el foco en un botón, Enter lo activa — no debe
   * colocar puntos ni disparar TOOL_DOWN (con «erase» activo borraba el ramal bajo el cursor
   * al pulsar Guardar). Los atajos de herramienta siguen funcionando. */
  const focoEnLienzo =
    tag === 'CANVAS' ||
    (typeof document !== 'undefined' &&
      (e.target === document.body ||
        e.target === document.documentElement ||
        (e.target as HTMLElement | null)?.id === 'pdfWrap'));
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
  } else if (
    focoEnLienzo &&
    TOOL_DOWN[engine.tool] &&
    (k === 'arrowleft' || k === 'arrowright' || k === 'arrowup' || k === 'arrowdown')
  ) {
    /* Cursor virtual del teclado (H-04): flechas mueven el cursor (Shift = 1 px), se
     * engancha al ancla más cercana y la anuncia; Enter coloca el punto ahí. */
    const ux = k === 'arrowleft' ? -1 : k === 'arrowright' ? 1 : 0;
    const uy = k === 'arrowup' ? -1 : k === 'arrowdown' ? 1 : 0;
    const paso = e.shiftKey ? 1 : PASO_CURSOR;
    const c = moverCursorTeclado(engine, ux * paso, uy * paso);
    engine.scheduleRender();
    engine._emitStatus(
      `Cursor ${Math.round(c.x)}, ${Math.round(c.y)}${c.ancla ? ` · ancla ${c.ancla}` : ''}`,
    );
    e.preventDefault();
  } else if (k === 'enter') {
    if (focoEnLienzo && engine.activeRamal) {
      if (e.shiftKey) {
        // Shift+Enter: añade un vértice en el cursor (engachado al ancla) sin cerrar.
        const c = moverCursorTeclado(engine, 0, 0, true);
        engine._emitStatus(
          `Cursor ${Math.round(c.x)}, ${Math.round(c.y)}${c.ancla ? ` · ancla ${c.ancla}` : ''}`,
        );
        const pp = engine.toPlane(engine.mouseX, engine.mouseY);
        TOOL_DOWN[engine.tool]?.(engine, pp.x, pp.y, engine.mouseX, engine.mouseY);
      } else {
        engine.finishRamal();
      }
      e.preventDefault();
    } else if (focoEnLienzo && engine.activeArea) {
      engine.finishArea();
      e.preventDefault();
    } else if (
      focoEnLienzo &&
      (engine.tool === 'guide' || engine.tool === 'muro') &&
      engine._guideStart
    ) {
      // Ítem 2: Enter también cierra (commitea) la guía/muro en construcción.
      commitOpenGuide(engine);
      e.preventDefault();
    } else if (focoEnLienzo && engine.tool === 'canal' && engine._canalEje) {
      // Fase de ancho del canal (3er clic): Enter commitea con el ancho bajo el cursor.
      const mp = engine.toPlane(engine.mouseX, engine.mouseY);
      commitCanalAncho(engine, mp.x, mp.y);
      e.preventDefault();
    } else if (focoEnLienzo && TOOL_DOWN[engine.tool]) {
      // Sin trazo en curso: Enter coloca el primer punto en el cursor del teclado
      // (engachado al ancla más cercana, H-04).
      const c = moverCursorTeclado(engine, 0, 0, true);
      engine._emitStatus(
        `Cursor ${Math.round(c.x)}, ${Math.round(c.y)}${c.ancla ? ` · ancla ${c.ancla}` : ''}`,
      );
      const pp = engine.toPlane(engine.mouseX, engine.mouseY);
      TOOL_DOWN[engine.tool](engine, pp.x, pp.y, engine.mouseX, engine.mouseY);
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
