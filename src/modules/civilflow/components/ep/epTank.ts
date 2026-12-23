/** Tanque hidroneumático del motor EPC: fracción útil por ley de Boyle (alfa con precarga),
 *  caudal mínimo (%), tiempo de ciclo (s), volumen útil (L), volumen mínimo calculado (L),
 *  volumen adoptado y útil disponible. Ej: qmin 0,64 L/s, 20 ciclos y precarga 90 %
 *  → vu 28,8 L y vtk 449 L. */
import type { EpcIn } from './epTypes.ts';

/** Resultados del tanque hidroneumático en litros (vu/vtk/vtkAdoptado/vuDisp) y adimensionales
 *  (alfa, qmin en L/s, tc en s, tanqueSel en L). */
export interface EpcTanque {
  alfa: number;
  qmin: number;
  tc: number;
  vu: number;
  vtk: number;
  tanqueSel: number;
  vtkAdoptado: number;
  vuDisp: number;
}

export function estadoTanque({
  alfa,
  vu,
  vuDisp,
  tanqueSel,
}: Pick<EpcTanque, 'alfa' | 'vu' | 'vuDisp' | 'tanqueSel'>) {
  if (!(alfa > 0 && vu > 0 && Number.isFinite(vuDisp))) return 'Sin determinar';
  if (vuDisp + 1e-9 < vu) return 'Insuficiente';
  return tanqueSel > 0 ? 'Cumple' : 'Mínimo calculado';
}

/** Calcula la fracción útil (Boyle con precarga), el ciclo y los volúmenes del tanque; si el
 *  usuario elige un tanque comercial se adopta y se informa su volumen útil disponible.
 *  Ej: alfa 0,0642 y vu 28,8 L → vtk 449 L; tanqueSel 500 L → vuDisp 32,1 L. */
export function calcularTanque(
  ep: EpcIn,
  qb: number,
  ciclos: number,
  patm: number,
  pn2Mca: number,
  ponMca: number,
  poffMca: number,
): EpcTanque {
  const qmin = (qb * ep.qminp) / 100;
  const alfa =
    ep.dif > 0 ? (pn2Mca + patm) / (ponMca + patm) - (pn2Mca + patm) / (poffMca + patm) : 0;
  const tc = 3600 / ciclos;
  const vu = (qmin * tc) / 4;
  const vtk = alfa > 0 ? vu / alfa : 0;
  const tanqueSel = Math.max(0, ep.tanqueSel || 0);
  const vtkAdoptado = tanqueSel > 0 ? tanqueSel : vtk;
  const vuDisp = alfa > 0 ? alfa * vtkAdoptado : 0;
  return { alfa, qmin, tc, vu, vtk, tanqueSel, vtkAdoptado, vuDisp };
}
