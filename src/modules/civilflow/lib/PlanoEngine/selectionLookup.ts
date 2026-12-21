import type {
  PlanoRamal,
  PlanoBajante,
  PlanoTextAnnotation,
  PlanoArea,
  PlanoDimension,
  PlanoGuideLine,
  IPlanoEngineCore,
} from './PlanoState.ts';

/** Elemento actualmente seleccionado (`selId`) buscado en ramales, bajantes, textos, áreas, cotas y guías, en ese orden; `null` si no hay selección o el id ya no existe. Ej: `selId` de una cota → la devuelve (sin esta búsqueda, su arrastre nunca pasaba el chequeo `isDimension`). */
export function getSelected(
  engine: IPlanoEngineCore,
):
  | PlanoRamal
  | PlanoBajante
  | PlanoTextAnnotation
  | PlanoArea
  | PlanoDimension
  | PlanoGuideLine
  | null {
  if (!engine.selId) return null;
  // Las cotas faltaban aquí aunque selectAt()/selectById() las seleccionan bien — sel volvía
  // null en cada clic después del primero, así que el chequeo isDimension(sel) de _trySelDimDrag
  // nunca pasaba y ni la línea ni su etiqueta podían arrastrarse.
  return (engine.ramales.find((r) => r.id === engine.selId) ||
    engine.bajantes.find((b) => b.id === engine.selId) ||
    engine.textAnnots.find((t) => t.id === engine.selId) ||
    engine.areas.find((a) => a.id === engine.selId) ||
    engine.dims.find((d) => d.id === engine.selId) ||
    engine.guideLines.find((g) => g.id === engine.selId) ||
    null) as
    | PlanoRamal
    | PlanoBajante
    | PlanoTextAnnotation
    | PlanoArea
    | PlanoDimension
    | PlanoGuideLine
    | null;
}
