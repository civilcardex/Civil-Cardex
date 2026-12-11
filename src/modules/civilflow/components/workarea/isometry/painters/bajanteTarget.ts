/**
 * Resolución del DESTINO entre pisos de una bajante (revisión 2026-12-11): decide a qué
 * piso/elemento cae una bajante o montante con asociación entre pisos — primero la bomba
 * asociada, luego el fantasma cross-floor, y como respaldo el descargaEnId crudo.
 * Ej: montante de ac con descargaEnId al piso 1 → devuelve el z del P1 y el bajante de abajo.
 */
import { splitPtr } from '../../../../utils/keys.ts';
import { bombaEnIdDe } from '../../../../lib/PlanoEngine/nodeTypes.ts';
import type { IsoBajante, IsoRamal } from '../geometry';

export interface DestinoBajante {
  targetZ: number;
  targetRamal: IsoRamal | null | undefined;
  targetBajante: IsoBajante | null;
}

/**
 * Resuelve el destino entre pisos de una bajante.
 * @param b - Bajante o montante de origen.
 * @param netData - Ramales y bajantes de la red (incluye fantasmas cross-floor).
 * @param nptMap - Nivel (NPT (nivel de piso topografico), en m) por piso.
 * @returns Z del destino y el elemento real (ramal o bajante), o el piso propio si no hay destino.
 */
export function resuelveDestinoBajante(
  b: IsoBajante,
  netData: { ramales: IsoRamal[]; bajantes: IsoBajante[] },
  nptMap: Record<number, number>,
): DestinoBajante {
  let targetZ = nptMap[b.planNivel] || 0;
  /* El destino REAL provisional para una asociación bajante-a-bajante se busca vía su
   * CrossFloorGhost (applyBajanteAssociation siempre crea uno en el piso del destino,
   * registrando ghost.targetBajanteId): el (x,y) del ghost refleja las coordenadas crudas
   * del ORIGEN y solo sirve para localizar a qué piso/bajante apunta. Los bajantes
   * `_isCrossFloorGhost` nunca resuelven aquí su propio descargaEnId inverso. */
  let targetRamal: IsoRamal | null | undefined = null;
  let targetBajante: IsoBajante | null = null;
  // BOMBA asociada (orig. usuario): `bombaEnId` en la bajante superior resuelve a la
  // bomba del piso inferior — la columna de la bajante baja hasta el piso de la bomba
  // (alineados: unión vertical continua en el mismo x,y; desalineados: dos columnas y el
  // desvío lo cubre el ramal LD_ del piso de la bomba, que ya se dibuja como ramal).
  const bombaRef = bombaEnIdDe(b);
  if (bombaRef?.includes('|') && !b._isCrossFloorGhost) {
    const [pPlan, pId] = splitPtr(bombaRef, '');
    targetBajante =
      netData.bajantes.find(
        (bb) => !bb._isCrossFloorGhost && bb.id === pId && String(bb.planId) === pPlan,
      ) || null;
    if (targetBajante) {
      targetZ = nptMap[targetBajante.planNivel] || 0;
    }
  } else if (b.descargaEnId && !b._isCrossFloorGhost) {
    const ownRef = `${b.planId}|${b.id}`;
    const ghost = netData.bajantes.find(
      (bb) => bb._isCrossFloorGhost && bb.descargaEnId === ownRef,
    );
    if (ghost?.targetBajanteId) {
      targetBajante =
        netData.bajantes.find(
          (bb) =>
            !bb._isCrossFloorGhost && bb.id === ghost.targetBajanteId && bb.planId === ghost.planId,
        ) || null;
    }
    if (targetBajante) {
      targetZ = nptMap[targetBajante.planNivel] || 0;
    } else {
      // Respaldo defensivo para datos incompletos/desactualizados que no tienen ghost.
      const parts = splitPtr(b.descargaEnId, b.planId);
      const targetPlanId = parts[0];
      const targetId = parts[1];
      targetRamal = netData.ramales.find(
        (rr) => rr.id === targetId && String(rr.planId) === String(targetPlanId),
      );
      if (targetRamal) {
        targetZ = nptMap[targetRamal.planNivel] || 0;
      } else {
        targetBajante =
          netData.bajantes.find(
            (bb) =>
              !bb._isCrossFloorGhost &&
              bb.id === targetId &&
              String(bb.planId) === String(targetPlanId),
          ) || null;
        if (targetBajante) {
          targetZ = nptMap[targetBajante.planNivel] || 0;
        }
      }
    }
  }
  return { targetZ, targetRamal, targetBajante };
}
