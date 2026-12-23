/**
 * Punto de entrada estable del cálculo de aguas lluvias (ll (Lluvias)): re-exporta asociaciones,
 * áreas tributarias, distribución de caudal y filas de diseño desde `./rainwater/`.
 * Ej: `import { computeLlRows, type LlRow } from './rainwaterRows.ts'`.
 */
export {
  computeCanalBajanteRamalKeys,
  maxRamalPulgDeBajante,
  buildLlBajanteAssociations,
  getTributarioIds,
} from './rainwater/associations.ts';
export {
  type BajanteLl,
  qBajanteLl,
  areaParcialBajanteLl,
  materialComun,
  sumaOtrasAsociados,
  repartirOtrasCanal,
} from './rainwater/tributaryAreas.ts';
export { computeLlQMap } from './rainwater/flowDistribution.ts';
export { type LlRow, computeLlRows } from './rainwater/calculationRows.ts';
