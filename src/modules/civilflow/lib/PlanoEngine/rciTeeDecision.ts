/** Decisión ÚNICA de una unión rci (Red Contra Incendio) ambigua: el trazo quedó creado y el
 *  punto resaltado; aquí se aplica lo que el usuario eligió en el diálogo (partir el tronco
 *  elegido y unirlo, o no conectar). Ej: elegir "RRCI2 + RRCI5" divide a RRCI5 en el punto. */
import type { IPlanoEngineCore, PlanoRamal } from './PlanoState.ts';
import { autoSplitJunctionAndSumFlow } from './junctionAutoSplit.ts';
import { anclaTeeEnTronco, type UnionRci } from './intersectionTrim.ts';
import { fusionarPuntaRci } from './finishRamalMergeExtreme.ts';

/** Aplica las uniones claras y deja la primera ambigua al diálogo. Ej: dos laterales
 *  que llegan al mismo tronco lo dividen en tres tramos. */
export function aplicarUnionesRci(
  engine: IPlanoEngineCore,
  nuevo: PlanoRamal,
  uniones: UnionRci[],
  trazoOriginal?: number[][],
): void {
  if (uniones.length === 0) return;
  const porOrigen = new Map<string, PlanoRamal[]>(engine.ramales.map((r) => [r.id, [r]]));
  const anclar = (c: UnionRci['candidatos'][number], punto: number[]) => {
    const ramas = porOrigen.get(c.rama.id) ?? [];
    const rama = ramas.find((r) =>
      [r.pts[0], r.pts.at(-1)].some((p) => p && Math.hypot(p[0] - punto[0], p[1] - punto[1]) < 0.5),
    );
    if (!rama) return null;
    const troncos = porOrigen.get(c.tronco.id) ?? [];
    for (const tronco of troncos) {
      const ancla = anclaTeeEnTronco(tronco, punto, Math.max(0.5, 20 / (engine.zoom || 1)));
      if (ancla) return { rama, tronco, troncos, ...ancla };
    }
    return null;
  };

  for (const union of uniones) {
    if (!union.clara) continue;
    for (const candidato of union.candidatos) {
      const vigente = anclar(candidato, union.punto);
      if (!vigente) continue;
      const { rama, tronco, troncos, segmento, vertice } = vigente;
      const cantidad = engine.ramales.length;
      autoSplitJunctionAndSumFlow(engine, rama, { tronco, punto: union.punto, segmento, vertice });
      // El siguiente lateral puede caer sobre la continuación recién creada.
      if (engine.ramales.length > cantidad) troncos.push(engine.ramales[cantidad]);
    }
  }

  const ambigua = uniones.find((u) => !u.clara);
  if (!ambigua) {
    // El primer empalme consumió una punta. Solo si una tee separó las dos
    // puntas del trazo nuevo puede cerrarse también el codo del otro lado.
    const piezas = porOrigen.get(nuevo.id);
    if (trazoOriginal && piezas && piezas.length > 1) {
      const extremos = [trazoOriginal[0], trazoOriginal.at(-1)!];
      const esPunta = (p: number[]) =>
        extremos.some(([x, y]) => Math.hypot(x - p[0], y - p[1]) < 0.5);
      for (const pieza of piezas) {
        if (esPunta(pieza.pts[0]) && fusionarPuntaRci(engine, pieza, 'inicio')) break;
        if (esPunta(pieza.pts.at(-1)!) && fusionarPuntaRci(engine, pieza, 'fin')) break;
      }
    }
    return;
  }
  const candidatos = ambigua.candidatos.flatMap((c) => {
    const vigente = anclar(c, ambigua.punto);
    if (!vigente) return [];
    const { rama, tronco, vertice, segmento } = vigente;
    return [
      {
        ramaId: rama.id,
        troncoId: tronco.id,
        punto: [...ambigua.punto],
        vertice,
        segmento,
        etiqueta: `${rama.label || rama.id} + ${tronco.label || tronco.id}`,
      },
    ];
  });
  if (candidatos.length === 0) return;
  const punto = [...ambigua.punto];
  engine._teeRciPendiente = { punto, ramalId: nuevo.id, candidatos };
  engine.triggerTeeDecision({ punto, opciones: [...new Set(candidatos.map((c) => c.etiqueta))] });
}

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
      const ancla = anclaTeeEnTronco(tronco, cand.punto, Math.max(0.5, 20 / (engine.zoom || 1)));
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
