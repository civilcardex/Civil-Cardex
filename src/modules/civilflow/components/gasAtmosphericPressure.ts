import { numeroPositivo, patmDeAltitud } from '../utils/gasUtils.ts';

/** Decide qué presión atmosférica (la del aire según la altura sobre el mar) se usa en el diseño de gas (Gas). Sin
 * override manual manda la calculada desde la altitud; uno escrito a mano manda salvo que no sea un número válido,
 * y ahí se vuelve a la automática. Ej: altitud 2640 m sin override → '73.38' kPa; override '74,5' → '74.5' kPa;
 * override 'abc' → '73.38' kPa otra vez. */
export function presionAtmosfericaEfectiva(
  alt: string | number,
  override: string | null,
): { patm: string; patmEsAuto: boolean; patmAuto: string } {
  const patmAuto = patmDeAltitud(alt);
  const patmDraft = override ?? patmAuto;
  const patm = String(numeroPositivo(patmDraft, Number(patmAuto)));
  return { patm, patmEsAuto: patm === patmAuto, patmAuto };
}

/** Recupera el override manual guardado: si el valor persistido coincide con el automático, no hay override (null).
 * Ej: altitud 2640 m con patm guardada '73.38' → null; con '80' → '80' kPa manual. */
export function overrideDesdePersistido(
  alt: string | number,
  patm: string | null | undefined,
): string | null {
  return patm && patm !== patmDeAltitud(alt) ? patm : null;
}
