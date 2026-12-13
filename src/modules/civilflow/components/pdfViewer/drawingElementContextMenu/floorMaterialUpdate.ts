import { DIAM_BY_MAT } from '../../../constants/engineeringDataMaterials.ts';

type RamalMaterialRef = { id?: string; net?: string; tipo?: string; material?: string };

/** Lista por POSICIÓN qué ramales rci (Red Contra Incendio) del piso reciben el material nuevo, sin exigir identificador: el motor excluye el actual ya escrito y el documento incluye toda fila rci/ramal cuyo material difiera. Ej: [RRCI1 actual, fila sin id en Acero SCH 40] -> CPVC: engineIndices [1], docIndices [0, 1]. */
export function resolveRciFloorMaterialPropagation<R extends RamalMaterialRef>(
  ramales: readonly R[],
  currentId: string,
  newMaterial: string,
): { engineIndices: number[]; docIndices: number[] } {
  const engineIndices: number[] = [];
  const docIndices: number[] = [];
  ramales.forEach((r, indice) => {
    if (r.net !== 'rci' || r.tipo !== 'ramal') return;
    // ASIMETRÍA intencional (no fusionar): motor salta el actual (ya escrito vía
    // updateElementById); documento incluye al actual cuando su material difiere.
    // La posición manda: una coincidencia de id jamás sustituye el chequeo de
    // red+tipo hecho arriba para este objeto.
    if (r.id !== currentId) engineIndices.push(indice);
    if ((r.material || '') !== newMaterial) docIndices.push(indice);
  });
  return { engineIndices, docIndices };
}

/** Campos de diámetro a limpiar cuando el diámetro actual no existe en el material nuevo; vacío si se conserva. Ej: actual '1/2"' a PVC-S (2"-6") -> limpia diametro/diametroInicio/diametroFin. */
export function materialUpdateFields(
  current: { diametro?: string },
  newMaterial: string,
  skipDiameterReset: boolean,
): Record<string, string> {
  if (skipDiameterReset) return {};
  const allowed = DIAM_BY_MAT[newMaterial] || [];
  const cur = current.diametro || '';
  if (cur && !allowed.some((d) => d.n === cur)) {
    return { diametro: '', diametroInicio: '', diametroFin: '' };
  }
  return {};
}

/** ¿Hay espejo vivo de rci (Red Contra Incendio) para este plano al que escribir el material del piso? Ej: redes con clave '10' y planId '10' -> true. */
export function rciEstadoMatApplies(
  redes: Record<string, { mat?: string }> | null | undefined,
  planId: string,
): boolean {
  return !!redes?.[String(planId)];
}
