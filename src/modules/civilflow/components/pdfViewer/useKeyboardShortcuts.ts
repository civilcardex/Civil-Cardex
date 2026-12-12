// Atajos de teclado globales del visor (fuera de inputs/selects): 'r' ramal principal,
// 't' tributario, 'c' texto, 'h' grilla, 'g' snap, y Suprimir/Backspace borra la selección
// fantasma (el borrado del resto de elementos lo maneja el propio engine en su keydown).
// Los valores se leen vía ref para que el listener registrado una sola vez siempre vea el
// estado actual.
import { useEffect, useRef } from 'react';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';

interface UseKeyboardShortcutsParams {
  setSnapOn: React.Dispatch<React.SetStateAction<boolean>>;
  setTool: (t: string) => void;
  setTipoTramo: (t: 'ramal' | 'tributario') => void;
  setGridOn: React.Dispatch<React.SetStateAction<boolean>>;
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  /** Acceso de edición de la cuenta: en solo lectura ningún atajo de dibujo/borrado actúa. */
  puedeEditar: boolean;
}

/** Atajos de teclado del visor: r ramal principal, t tributario, c texto, h grilla, g snap y Suprimir borra la selección fantasma (el resto del borrado lo maneja el engine en su keydown); nunca actúan dentro de un INPUT/SELECT/TEXTAREA (foco en un campo) ni en solo lectura.
 * Los valores se leen vía ref para que el listener registrado una sola vez siempre vea el estado actual. */
export function useKeyboardShortcuts({
  setSnapOn,
  setTool,
  setTipoTramo,
  setGridOn,
  engineRef,
  puedeEditar,
}: UseKeyboardShortcutsParams): void {
  const latest = useRef({ setSnapOn, setTool, setTipoTramo, setGridOn, engineRef, puedeEditar });
  useEffect(() => {
    latest.current = { setSnapOn, setTool, setTipoTramo, setGridOn, engineRef, puedeEditar };
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'TEXTAREA'
      )
        return;
      const {
        setSnapOn: toggleSnap,
        setTool: selectTool,
        setTipoTramo: selectTipo,
        setGridOn: toggleGrid,
        engineRef: engRef,
        puedeEditar: editable,
      } = latest.current;
      // Solo lectura: ningún atajo muta (el motor también ignora sus propias teclas).
      if (!editable) return;
      if (e.key.toLowerCase() === 'g') {
        toggleSnap((p) => !p);
        e.preventDefault();
      }
      if (e.key.toLowerCase() === 'r') {
        selectTipo('ramal');
        selectTool('line');
        e.preventDefault();
      }
      // 't' de Tributario — NO en rci (la red contra incendio no tiene tributarios), mismo
      // gate del botón (isToolDisabledForNet); sin modificadores como la 'o'.
      if (
        e.key.toLowerCase() === 't' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        engRef.current?.activeNet !== 'rci'
      ) {
        selectTipo('tributario');
        selectTool('line');
        e.preventDefault();
      }
      if (e.key.toLowerCase() === 'c') {
        selectTool('text');
        e.preventDefault();
      }
      // 'o' de cOntador — SOLO af/gas (donde existe el botón) y sin modificadores
      // (Ctrl/Cmd+O es del navegador; misma doctrina que la rama 'l' del engine).
      if (
        e.key.toLowerCase() === 'o' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        ['af', 'gas'].includes(engRef.current?.activeNet ?? '')
      ) {
        selectTool('cont');
        e.preventDefault();
      }
      if (e.key.toLowerCase() === 'h') {
        toggleGrid((p) => !p);
        e.preventDefault();
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (engRef.current) {
          const eng = engRef.current;
          // El engine ya maneja Suprimir por completo (PlanoEngine._onKeyDownHandler):
          // multiSel, ramal único (recorte del segmento del clic de selección vía
          // _selPointCvs) y deleteSelected — este listener solo cubre el borrado de la
          // selección fantasma, que el engine no toca.
          if (eng.selectedGhostId) {
            eng.deleteSelected([eng.selectedGhostId]);
            e.preventDefault();
          }
        }
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);
}
