/** Decisión ÚNICA de una unión rci (Red Contra Incendio) ambigua: el trazo quedó creado y el
 *  punto resaltado; aquí se aplica lo que el usuario eligió en el diálogo (partir el tronco
 *  elegido y unirlo, o no conectar). Ej: elegir "RRCI2 + RRCI5" divide a RRCI5 en el punto. */
import type { IPlanoEngineCore } from './PlanoState.ts';
import { autoSplitJunctionAndSumFlow } from './junctionAutoSplit.ts';
import { anclaTeeEnTronco } from './intersectionTrim.ts';

/** Resuelve la unión pendiente: indice = posición del emparejamiento en `candidatos`
 *  (el mismo orden de `opciones` del diálogo), -1 o índice fuera = no conectar. En ambos
 *  casos el resaltado se retira y el trazo queda editable. */
export function resolverTeeRciPendiente(engine: IPlanoEngineCore, indice: number): void {
  const pend = engine._teeRciPendiente;
  engine._teeRciPendiente = null;
  if (!pend) return;
  const cand = indice >= 0 ? pend.candidatos[indice] : undefined;
  if (cand) {
    const rama = engine.ramales.find((x) => x.id === cand.ramaId);
    const tronco = engine.ramales.find((x) => x.id === cand.troncoId);
    if (rama && tronco) {
      // Re-anclar contra los pts VIVOS del tronco (pudo cambiar desde la clasificación).
      const ancla = anclaTeeEnTronco(tronco, cand.punto);
      if (ancla) {
        autoSplitJunctionAndSumFlow(engine, rama, {
          tronco: { id: tronco.id },
          punto: [...cand.punto],
          vertice: ancla.vertice,
          segmento: ancla.segmento,
        });
      }
    }
  }
  engine._markDirty();
  engine.render();
}
