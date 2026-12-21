import { caudalSanitarioLps } from './sanitaryFlow.ts';

/** Q (Caudal) de la columna de ventilación en L/s desde UD (Unidades de Desague): entra al Wyly-Eaton (formula de ventilacion sanitaria) de ventStackCalc. Motor de VENTILACIÓN independiente: depende del sanitario, nunca del suministro. Ej: caudalVentilacionLps(30) ≈ 1.2053 L/s. */
export function caudalVentilacionLps(ud: number): number {
  return caudalSanitarioLps(ud);
}
