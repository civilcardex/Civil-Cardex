import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { CallbacksVisor } from './engineInit/renderLamina.ts';

/** Conecta los eventos del visor mientras el motor está activo y devuelve su limpieza (restaura setTool). Ej: tras cerrar y reabrir el plano, una pulsación debe producir una sola acción. */
export function instalaEventosDelMotor(
  eng: PlanoEngine,
  callbacksRef: { current: CallbacksVisor },
): () => void {
  eng.onSelect((el) => callbacksRef.current.onSelect(el));
  eng.onStatus((msg) => callbacksRef.current.onStatus(msg));
  eng.onDelete((ids) => callbacksRef.current.onDelete(ids));
  eng.onActiveNetChange((net) => callbacksRef.current.setActiveNet(net));
  eng.onAlert((title, msg) => callbacksRef.current.onAlert(title, msg));
  eng.onAccesorioModal((data) => callbacksRef.current.onAccesorioModal(data));
  eng.onTeeDecision((data) => callbacksRef.current.onTeeDecision(data));
  eng.onDirty(() => {
    eng._dirty = true;
    callbacksRef.current.onDirty(eng);
  });
  eng.onRequestText((x, y, cb) => callbacksRef.current.onRequestText(x, y, cb));
  const origSetTool = eng.setTool.bind(eng);
  eng.setTool = (t) => {
    origSetTool(t);
    callbacksRef.current.onToolChange(t);
  };
  return () => {
    eng.setTool = origSetTool;
  };
}
