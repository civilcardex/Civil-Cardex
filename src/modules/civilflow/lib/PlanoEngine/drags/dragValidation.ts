/**
 * Validadores al SOLTAR un arrastre: dirección de flujo (contraflujo san/ll/vent), re-ancla de
 * tributario a un ramal que no es su padre, y rotación de rescate al pegar sobre un bajante con
 * ángulo inválido. Extraído verbatim de handleDragUp.ts — los consumen dragUpVertex y
 * dragUpRamalBody. Ej: dragFlowCheck(engine, ram, linked) devuelve el mensaje de alerta si el
 * ramal quedó fluyendo al revés.
 */
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';
import {
  ramalFlowDirectionCheck,
  checkRamalAnglesExcludingConnections,
} from '../PlanoEngineDrawing.ts';

/**
 * Valida la dirección de flujo al soltar un arrastre en redes de gravedad y ventilación:
 * san (Sanitaria), ll (Lluvias) y vent (Ventilacion), usando tolerancia de 0.5 px e incluyendo
 * los ramales enlazados (`linkedRamales`). Se ejecuta antes de autoSplit; si viola, devuelve el
 * mensaje de alerta para revertir el arrastre completo.
 * Ej: ramal san arrastrado en contraflujo → string de error; ramal af (Agua Fria) → `null`.
 */
export function dragFlowCheck(
  engine: IPlanoEngineCore,
  ram: PlanoRamal,
  linkedRamales: PlanoRamal[],
): string | null {
  for (const r of [ram, ...linkedRamales]) {
    if (!r || !r.pts || r.pts.length < 2) continue;
    if (r.net !== 'san' && r.net !== 'll' && r.net !== 'vent') continue;
    const err = ramalFlowDirectionCheck(engine, r, [], 0.5);
    if (err) return err;
  }
  return null;
}

/**
 * Detecta si al arrastrar un tributario con `padre` asignado uno de sus extremos aterrizó (a
 * `< 0.5 px`) sobre un vértice de otro ramal de la misma red que NO es su padre. Permite
 * tributario-a-tributario en af (Agua Fria), ac (Agua Caliente) y gas (Gas) cuando comparten
 * el mismo padre. Devuelve `false` si no tiene `padre` o menos de 2 puntos.
 * Ej: tributario de RAF1 soltado sobre RAF2 → `true`.
 */
export function draggedOntoWrongPadre(engine: IPlanoEngineCore, ram: PlanoRamal): boolean {
  if (!ram.pts || ram.pts.length < 2) return false;
  if (!ram.padre) return false;
  const TOL = 0.5;
  for (const ep of [ram.pts[0], ram.pts[ram.pts.length - 1]]) {
    for (const other of engine.ramales) {
      if (other.id === ram.id || other.net !== ram.net) continue;
      const touches = other.pts?.some(([x, y]) => Math.hypot(x - ep[0], y - ep[1]) < TOL);
      if (!touches || other.id === ram.padre) continue;
      // La unión tributario-a-tributario de AC/AF/gas está permitida cuando ambos comparten el
      // mismo padre seleccionado — misma regla que autoSplitJunctionAndSumFlow (ruta de dibujo).
      if (
        other.tipo === 'tributario' &&
        (other.net === 'af' || other.net === 'ac' || other.net === 'gas') &&
        other.padre === ram.padre
      ) {
        continue;
      }
      return true;
    }
  }
  return false;
}

/**
 * Intenta rescatar un ramal recto de 2 puntos cuyo extremo arrastrado se pegó a un bajante
 * (`< 1.5 px`) con ángulo fuera de cuadrícula: gira el extremo opuesto (solo si está libre a
 * `≥ 0.5 px` de otros ramales y bajantes) al múltiplo más cercano de 90° en gas (Gas) o
 * tributario af (Agua Fria)/ac (Agua Caliente), o 45° en el resto. Nunca opera en san (Sanitaria)
 * ni ll (Lluvias), ni con tramos de longitud `< 0.1 px` o ya alineados (`< 1°`).
 * Ej: tramo recto de 2 puntos en af a 42° pegado a MAF1 con extremo opuesto libre → gira a 45° y devuelve `true`.
 */
export function tryRotateToValidAngle(
  engine: IPlanoEngineCore,
  ram: PlanoRamal,
  ptIdx: number,
  linkedOk: boolean,
): boolean {
  if (!linkedOk) return false;
  if (ram.net === 'san' || ram.net === 'll') return false;
  const pts = ram.pts;
  if (!pts || pts.length !== 2) return false;
  const anchorIdx = ptIdx === 0 ? 0 : 1;
  const [ax, ay] = pts[anchorIdx];
  const baj = engine.bajantes.find(
    (b) => b.net === ram.net && Math.hypot(b.x - ax, b.y - ay) < 1.5,
  );
  if (!baj) return false;
  const opp = pts[1 - anchorIdx];
  const TOL = 0.5;
  for (const other of engine.ramales) {
    if (other.id === ram.id) continue;
    if (other.pts?.some(([x, y]) => Math.hypot(x - opp[0], y - opp[1]) < TOL)) return false;
  }
  if (
    engine.bajantes.some((b) => b.id !== baj.id && Math.hypot(b.x - opp[0], b.y - opp[1]) < TOL)
  ) {
    return false;
  }
  const step =
    ram.net === 'gas' || ((ram.net === 'af' || ram.net === 'ac') && ram.tipo === 'tributario')
      ? 90
      : 45;
  const dx = opp[0] - ax,
    dy = opp[1] - ay;
  const len = Math.hypot(dx, dy);
  if (len < 0.1) return false;
  const curDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const snappedDeg = Math.round(curDeg / step) * step;
  if (Math.abs(snappedDeg - curDeg) < 1) return false;
  const rad = (snappedDeg * Math.PI) / 180;
  pts[1 - anchorIdx] = [ax + len * Math.cos(rad), ay + len * Math.sin(rad)];
  return checkRamalAnglesExcludingConnections(engine, { ...ram, pts });
}
