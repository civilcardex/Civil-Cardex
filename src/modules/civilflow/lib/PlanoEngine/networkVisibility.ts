import type { IPlanoEngineCore } from './PlanoState.ts';

/** Muestra u oculta una red (el "ojo" de la barra de redes): capa de visibilidad,
 *  no borra nada — lo oculto sigue guardado y vuelve al quitar el ojo.
 *  Ej: ocultar la red Sanitaria la esconde sin borrarla. */
export function setNetHidden(engine: IPlanoEngineCore, netId: string, hidden: boolean): void {
  if (hidden) engine._hiddenNets.add(netId);
  else engine._hiddenNets.delete(netId);
  // _hiddenNets entra en la firma del índice 2D y este cambio NO pasa por markDirty: sin
  // avanzar la revisión aquí, ocultar/mostrar una red dejaría el índice (y el hit-testing)
  // con la geometría anterior.
  const eng = engine as IPlanoEngineCore & { _revFrame?: number };
  eng._revFrame = (eng._revFrame ?? 0) + 1;
  engine.render();
}

/** Pone o quita el candado de una red: bloquea el dibujo pero deja el plano legible.
 *  Ej: la red de gas se puede ver sin poder modificarla mientras se revisa la sanitaria. */
export function setNetLocked(engine: IPlanoEngineCore, netId: string, locked: boolean): void {
  if (locked) engine._lockedNets.add(netId);
  else engine._lockedNets.delete(netId);
  engine.render();
}
