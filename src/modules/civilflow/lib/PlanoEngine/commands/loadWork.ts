import type PlanoEngine from '../PlanoEngine.ts';
import type { PlanoNetCounts } from '../PlanoState.ts';
import { devError } from '../../../../../utils/devError.ts';
import { applyWorkData } from '../PlanoPersistence.ts';
import {
  autoDetectRamalConnections,
  podarReferenciasStaleDeBajantes,
  ensureRpCntRamal,
} from '../PlanoEngineNetwork.ts';
import { sellarAsociacionesCanalBajante } from '../channelAssociation.ts';
import { reabsorberMuonesRci } from '../rciStubRepair.ts';
import { fusionarCodosRci, limpiarCodosEnBajantes } from '../rciCornerMerge.ts';
import { invalidarIndiceGeometria } from '../renderers/frameIndex.ts';

/** Aplica un trabajo guardado (JSON u objeto PlanoWorkData) al motor: reemplaza elementos y estado (npt (nivel de piso topografico), scaleM (escala metros por pixel)) y re-deriva conexiones. El historial se resetea ANTES de la foto para no revivir snapshots del piso anterior. */
export function loadWorkCommand(engine: PlanoEngine, json: string | object): void {
  try {
    const d = (typeof json === 'string'
      ? JSON.parse(json)
      : json) as unknown as import('../PlanoPersistence.ts').PlanoWorkData;
    applyWorkData(
      engine as unknown as {
        scaleM: number;
        definedScaleM: number;
        activeNet: string;
        lineWidthScale?: number;
        ramales: unknown[];
        dims: unknown[];
        textAnnots: unknown[];
        bajantes: unknown[];
        areas: unknown[];
        nptLevels: unknown[];
        crossFloorGhosts: unknown[];
        guideLines: unknown[];
        selId: string | null;
        activeRamal: unknown;
        activeArea: unknown;
        _netCounts: Record<string, PlanoNetCounts>;
        _dirty: boolean;
        render: () => void;
        [key: string]: unknown;
      },
      d,
    );
    /* Antes de la autodetección: un split rci con el corte casi en un vértice deja un
     * muñón de 0,0x m que impide ver el ramal como uno solo (ped. usuario 2026-12-10). */
    reabsorberMuonesRci(engine as unknown as Parameters<typeof reabsorberMuonesRci>[0]);
    /* Un codo estampado sobre un bajante/montante/gabinete no existe: el ramal termina ahí.
     * Se limpia antes de fusionar para que los datos viejos no conserven el falso codo. */
    const limpios = limpiarCodosEnBajantes(engine);
    const fusionados = fusionarCodosRci(engine);
    autoDetectRamalConnections(engine);
    podarReferenciasStaleDeBajantes(engine);
    sellarAsociacionesCanalBajante(engine);
    ensureRpCntRamal(engine);
    if (fusionados || limpios) {
      invalidarIndiceGeometria(engine);
      engine.render();
    }
    if (engine._history) {
      // Reset ANTES de la foto: el stack puede traer snapshots del piso ANTERIOR — un
      // Ctrl+Z los restauraba en el motor ya bajo el id del piso nuevo (fotocopia
      // cross-piso persistida por el autosave). La foto de abajo queda como base.
      engine._history.reset();
      engine._history.saveSnapshot();
    }
  } catch (e) {
    devError('Error loading work:', e);
  }
}
