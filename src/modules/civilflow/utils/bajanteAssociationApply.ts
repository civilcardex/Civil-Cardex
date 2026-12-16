import { clearBajanteAssociation } from './bajanteAssociationClear.ts';
import { splitPtr } from './keys.ts';
// Asociación ENTRE PISOS (apply): escribe AMBOS punteros (source.descargaEnId, target.origenId),
// siempre crea el fantasma (confirmación visual permanente del enlace) y el ramal de desvío
// Ldesvio solo cuando los dos no están ya alineados.
import type { SyncPlanInput } from './drawingSync.ts';
import type { IPlanoEngineCore } from '../lib/PlanoEngine/PlanoState.ts';
import {
  decideBajanteAssociation,
  buildBajanteAssociationRepresentation,
} from './bajanteAssociationDecision.ts';
import { aFrameDe } from './crossFloorStorage.ts';
import { aplicarHerenciaRemota, escribirEnlaceLocal } from './bajanteLinkWrites.ts';
import { escribirRepresentacionDeAsociacion } from './bajanteRepresentation.ts';
import { writeSanDrawingSync, writeHydroDrawingSync } from './drawingSync.ts';
import { isAligned, readBajanteLink } from './bajanteAssoc/index.ts';
import type { AssocEndpoint } from './bajanteAssoc/index.ts';
import { emitAparatosClear, emitSanSync, EV_STORAGE } from './fixtureEvents.ts';

/** Aplica la asociación ENTRE PISOS source→target: escribe los dos punteros (descargaEnId/origenId), crea siempre el fantasma XFG en el piso del target y el LDesvio en el del source si no están alineados, y hereda la carga (UC/UD) por el libro ucAplicado. */
export function applyBajanteAssociation(
  eng: IPlanoEngineCore,
  source: AssocEndpoint,
  target: AssocEndpoint,
  plans: SyncPlanInput[],
): { aligned: boolean } {
  const loadedPlanId = String(eng._loadedPlanId ?? '');
  // Decisión pura (sentido/alineación/piso superior) en bajanteAssociationDecision: aquí
  // solo se captura la alineación, igual que antes (isAligned lee los orígenes de
  // calibración guardados), y todas las escrituras quedan en este propietario.
  const decision = decideBajanteAssociation(source, target, isAligned(source, target));
  const { linkValue, reverseValue, aligned } = decision;

  // Enlaces en conflicto: si el destino ya colgaba de OTRO origen, o el origen descargaba
  // en OTRO destino, limpiar esos enlaces PRIMERO (cambiar de asociado sin esto dejaba al
  // otro extremo como escritor rancio: su propagación en vivo re-empujaba su agregado viejo
  // sobre la herencia nueva). La UI ya limpia el previo del mismo extremo; esto cubre el
  // extremo opuesto. Idempotente: con punteros ya nulos no hace nada.
  try {
    const curSrc = readBajanteLink(eng, source.planId, source.id);
    if (curSrc.descargaEnId && curSrc.descargaEnId !== linkValue)
      clearBajanteAssociation(
        eng,
        source.planId,
        source.id,
        source.net,
        curSrc.descargaEnId,
        plans,
      );
    const curTgt = readBajanteLink(eng, target.planId, target.id);
    if (curTgt.origenId && curTgt.origenId !== reverseValue) {
      const [opPlan, opId] = splitPtr(curTgt.origenId, '');
      if (opPlan && opId)
        clearBajanteAssociation(
          eng,
          opPlan,
          opId,
          target.net,
          `${target.planId}|${target.id}`,
          plans,
        );
    }
  } catch {
    /* limpieza best-effort */
  }

  escribirEnlaceLocal(eng, loadedPlanId, source, target, decision, plans);

  // Layout de la asociación (orig. usuario): el FANTASMA (anillo del bajante superior) y el
  // Ldesvio viven en el PISO INFERIOR; el piso superior solo lleva los marcadores (círculo
  // punteado + línea punteada de renderCrossFloorGhosts) referenciando el Ldesvio y el bajante
  // inferior. `upper`/`lower` por NPT — en ambos flujos de la UI el source es el superior, pero
  // se deriva de npt para no depender de eso.
  // Representación entre pisos construida sin escribir (bajanteAssociationDecision): la
  // traducción entre hojas se captura aquí con aFrameDe, en este mismo punto de antes —
  // upperEnLower apunta a dónde cae la columna superior FÍSICAMENTE en la hoja inferior y
  // ghostPos/ghost al punto del inferior en la hoja superior (targetBajanteId = superior).
  const representation = buildBajanteAssociationRepresentation(decision, aFrameDe);
  const { upper, lower, ldId } = representation;
  escribirRepresentacionDeAsociacion(eng, loadedPlanId, representation, aligned, plans);

  aplicarHerenciaRemota(eng, loadedPlanId, source, target, aligned, upper, lower, ldId, plans);

  // Refresco garantizado tras asociar (en vivo, orig. usuario): reescribir las claves de sync
  // reconstruye el árbol de conectividad (con el enlace nuevo) y los eventos hacen que panel y
  // tablas relean storage al instante.
  try {
    writeSanDrawingSync(plans);
    writeHydroDrawingSync(plans);
    emitAparatosClear();
    emitSanSync();
    window.dispatchEvent(new Event(EV_STORAGE));
  } catch {
    /* ignore */
  }
  eng.render();
  eng._markDirty();
  return { aligned };
}
