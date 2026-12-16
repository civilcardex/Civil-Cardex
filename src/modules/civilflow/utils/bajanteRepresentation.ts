import { writeBajantePropToDrawing } from './writeDiameterToDrawing.ts';
import type { SyncPlanInput } from './drawingSync.ts';
import type { IPlanoEngineCore } from '../lib/PlanoEngine/PlanoState.ts';
import {
  writeCrossFloorGhost,
  createCrossFloorLdesvioRamal,
  buildLdesvioRamal,
  nextRamalLabel,
} from './associateBajanteAcrossFloors';
import type { BajanteAssociationRepresentation } from './bajanteAssociationDecision.ts';
import { markAssocLayout } from './assocLayoutMigration.ts';
import { pisoLbl } from '../constants';
import {
  setBajanteDesplazamientoInStorage,
  registrarLdesvioComoAsociado,
} from './bajanteAssoc/index.ts';
import { bajanteLocalDe } from './bajanteLinkWrites.ts';

/** Escribe la representación entre pisos ya construida por `buildBajanteAssociationRepresentation`:
 *  fantasma XFG (fantasma entrepisos), diámetro heredado, anillo de desplazamientos y ramal de
 *  desvío LD_ solo cuando no están alineados. No recalcula decisión ni sentido. */
export function escribirRepresentacionDeAsociacion(
  eng: IPlanoEngineCore,
  loadedPlanId: string,
  representation: BajanteAssociationRepresentation,
  aligned: boolean,
  plans: SyncPlanInput[],
): void {
  const { upper, lower, ldId, upperEnLower, ghost, desplazamiento, dNominalHeredado } =
    representation;
  writeCrossFloorGhost(upper.planId, ghost);
  markAssocLayout(upper.planId);
  // Diámetro (orig. usuario): el bajante inferior asociado toma el dNominal del SUPERIOR
  // (escritura directa al storage + campo vivo; bypass del guard de reducción de ramales —
  // el usuario quiere que tome el diámetro del superior incondicionalmente). El fantasma ya
  // nace con ese dNominal y los cambios posteriores del superior lo sincronizan solos.
  if (dNominalHeredado) {
    writeBajantePropToDrawing(
      `${lower.id}-${lower.planId}`,
      lower.net,
      'dNominal',
      dNominalHeredado,
      plans,
    );
    if (loadedPlanId === lower.planId) {
      const liveLower = bajanteLocalDe(eng, lower.id);
      if (liveLower) liveLower.dNominal = dNominalHeredado;
    }
  }
  if (loadedPlanId === upper.planId) {
    eng.crossFloorGhosts = [
      ...eng.crossFloorGhosts.filter(
        (g) => !(g.sourcePlanId === lower.planId && g.sourceBajanteId === lower.id),
      ),
      ghost,
    ];
  }

  // El anillo (desplazamientos) SOLO cuando NO están alineados (orig. usuario): alineados no
  // se crea Ldesvio ni etiqueta de fantasma — el bajante inferior ya está en su sitio y su
  // propia etiqueta basta; el marcador del piso superior queda suprimido por coincidir con el
  // bajante real (overlapReal en renderCrossFloorGhosts).
  if (!aligned) {
    if (loadedPlanId === lower.planId) {
      const lvl = eng.nivelActual?.label ?? '';
      if (lvl) {
        const lowBaj = bajanteLocalDe(eng, lower.id);
        if (lowBaj) {
          const desp = { ...(lowBaj.desplazamientos || {}) };
          desp[lvl] = {
            dx: desplazamiento.dx,
            dy: desplazamiento.dy,
            Ldesvio: ldId,
          };
          // El anillo (en la posición del bajante superior) muestra siempre el flujo SUBIENDO
          // (orig. usuario) — vía ghostData del nivel, sin tocar la dirección propia de B.
          const gd = { ...(lowBaj.ghostData || {}) };
          gd[lvl] = { ...(gd[lvl] ?? {}), direccion: 'sube' };
          eng.updateElementById(lower.id, { desplazamientos: desp, ghostData: gd });
        }
      }
    } else {
      // El piso inferior no está cargado (asociar desde el piso superior) — mismo bookkeeping,
      // escrito directo al storage de ese piso.
      setBajanteDesplazamientoInStorage(
        lower.planId,
        lower.id,
        pisoLbl(lower.nivelN),
        {
          dx: desplazamiento.dx,
          dy: desplazamiento.dy,
          Ldesvio: ldId,
        },
        'sube',
      );
    }
  }
  markAssocLayout(lower.planId);

  if (!aligned) {
    // Ldesvio en el PISO INFERIOR: del punto del bajante superior (traducido a esta hoja) al
    // inferior.
    createCrossFloorLdesvioRamal(
      lower.planId,
      upper.id,
      lower.net,
      upperEnLower.x,
      upperEnLower.y,
      lower.x,
      lower.y,
      upper.dNominal || '',
      lower.nivelN,
    );
    if (loadedPlanId === lower.planId) {
      const existing = eng.ramales.find((r) => r.id === ldId);
      const label = existing?.label || nextRamalLabel(lower.net, eng.ramales);
      const ramal = buildLdesvioRamal(
        ldId,
        label,
        lower.net,
        upperEnLower.x,
        upperEnLower.y,
        lower.x,
        lower.y,
        upper.dNominal || '',
        lower.nivelN,
        eng.scaleM || 0.5,
        existing ? existing.bloqueado : true,
      );
      eng.ramales = [...eng.ramales.filter((r) => r.id !== ldId), ramal as never];
    }
    // El LD es un RAMAL ASOCIADO del elemento al que llega (el original): queda registrado en
    // `recibeDeIds` + `asocManual` y con `fin` = su código → "Ramal asociado" sale MARCADO en
    // el panel derecho y en el menú contextual, y el estado es el REAL (no visual) — también
    // para los MONTANTES (misma lógica de asociación) (orig. usuario).
    const lowCode = lower.code || lower.id;
    registrarLdesvioComoAsociado({
      planId: lower.planId,
      bajanteId: lower.id,
      bajanteCode: lowCode,
      ldId,
      eng,
    });
    if (loadedPlanId === lower.planId) {
      const liveLow = bajanteLocalDe(eng, lower.id);
      if (liveLow) {
        const recibe = new Set(liveLow.recibeDeIds || []);
        const manual = new Set(liveLow.asocManual || []);
        recibe.add(ldId);
        manual.add(ldId);
        eng.updateElementById(lower.id, {
          recibeDeIds: [...recibe],
          asocManual: [...manual],
        });
      }
      const liveLd = eng.ramales.find((r) => r.id === ldId);
      if (liveLd && liveLd.fin !== lowCode) eng.updateElementById(ldId, { fin: lowCode });
    }
  }
}
