/** Validadores al SOLTAR un arrastre: dirección de flujo (contraflujo san (Sanitaria)/ll (Lluvias)/vent (Ventilación)), re-ancla de tributario a un ramal que no es su padre y rotación de rescate sobre bajante con ángulo inválido. Los consumen dragUpVertex y dragUpRamalBody.
 * Ej: dragFlowCheck devuelve el mensaje de alerta si el ramal quedó fluyendo al revés.
 */
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';
import {
  ramalFlowDirectionCheck,
  checkRamalAnglesExcludingConnections,
} from '../PlanoEngineDrawing.ts';

/** Valida dirección de flujo al soltar en redes de gravedad/ventilación — san (Sanitaria), ll (Lluvias), vent (Ventilación) — con tolerancia 0.5 px, incluidos los linkedRamales; corre antes de autoSplit y si viola devuelve el mensaje para revertir el arrastre completo.
 * Ej: ramal san (Sanitaria) en contraflujo → string de error; ramal af (Agua Fría) → null.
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

/** Detecta si un tributario con padre asignado aterrizó (a <0.5 px) sobre un vértice de otro ramal de su red que NO es su padre; permite tributario-a-tributario en af (Agua Fría)/ac (Agua Caliente)/gas (Gas) con el mismo padre. Sin padre o con <2 puntos → false.
 * Ej: tributario de RAF1 soltado sobre RAF2 → true.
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

/** Rescata un ramal recto de 2 puntos cuyo extremo se pegó a un bajante (<1.5 px) con ángulo fuera de cuadrícula: gira el extremo opuesto (solo si está libre a ≥0.5 px de ramales/bajantes) al múltiplo cercano de 90° en gas (Gas) o tributario af (Agua Fría)/ac (Agua Caliente), o 45° en el resto.
 * Nunca en san (Sanitaria)/ll (Lluvias) ni con tramos <0.1 px o ya alineados (<1°). Ej: tramo af (Agua Fría) a 42° pegado a MAF1 con extremo libre → gira a 45° y devuelve true.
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
