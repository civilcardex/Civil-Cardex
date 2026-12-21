import { caudalSanitarioLps } from './sanitaryFlow.ts';

/** Qd (caudal de diseño) de bomba de aguas residuales en L/s desde UD (Unidades de Desague), con el redondeo a 2 decimales del Excel maestro. Motor de BOMBEO independiente: depende del sanitario, nunca del suministro. Ej: caudalBombaARLps(120) = 2.76. */
export function caudalBombaARLps(ud: number): number {
  return +caudalSanitarioLps(ud).toFixed(2);
}
