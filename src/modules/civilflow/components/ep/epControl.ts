/** Control con variador del equipo EPC: precarga del tanque como % de la presión de arranque,
 *  conversión de arranque/parada/precarga a bar y evaluación única de la parada contra el
 *  límite admisible (Perfil o P máx. del sistema). Ej: arranque 56 m.c.a. con precarga 90 %
 *  → 50,4 m.c.a. (4,94 bar) y parada 61 m.c.a. (5,98 bar). */
import { evaluarPmax, type EpcPmaxEval } from './epDiagnostics.ts';
import type { EpcIn } from './epTypes.ts';

/** Valores de control del variador: evaluación de P máx., precarga y presiones en bar. */
export interface EpcControl {
  pmaxEval: EpcPmaxEval;
  pn2Mca: number;
  ponBar: number;
  poffBar: number;
  pn2Bar: number;
}

/** Calcula la precarga (pn2 % del arranque, 90 % por defecto) y las presiones en bar, y evalúa
 *  la parada contra el límite admisible. Ej: ponMca 56 y poffMca 61 → pn2 50,4 m.c.a. */
export function calcularControl(ep: EpcIn, ponMca: number, poffMca: number): EpcControl {
  const pmaxEval = evaluarPmax(poffMca, ep.poffmax, ep.pmax);
  const pn2Mca = ponMca * ((ep.pn2Pct ?? 90) / 100 || 0.9);
  const ponBar = ponMca * 0.0980665;
  const poffBar = poffMca * 0.0980665;
  const pn2Bar = pn2Mca * 0.0980665;
  return { pmaxEval, pn2Mca, ponBar, poffBar, pn2Bar };
}
