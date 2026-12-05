import type { IPlanoEngineCore } from '../PlanoState.ts';
import { calculateRamalLength } from '../PlanoEngineDrawing.ts';
import { indicesDeMotor } from '../engineIndices.ts';

/** Los 6 índices id→pieza que arma `indicesDeMotor` (ramales, bajantes, textos, guías, áreas, cotas). */
type IndicesDelMotor = ReturnType<typeof indicesDeMotor>;

/** Caché por OBJETO de gesto (`engine.multiDrag`): durante el arrastre solo cambian
 *  coordenadas, nunca se reasignan las colecciones del motor, así que los índices valen
 *  hasta soltar. Se invalida si `engine.ramales` dejó de ser la misma colección (deshacer/
 *  rehacer la REPLACE por clones y los índices viejos apuntarían a objetos huérfanos).
 *  WeakMap: el gesto terminado no queda retenido. Ej: grupo de 50 elementos = 1 índice por
 *  gesto, no 50 por mousemove. */
const indicesPorGesto = new WeakMap<
  object,
  { ramales: IPlanoEngineCore['ramales']; idx: IndicesDelMotor }
>();

/** Arrastre de SELECCIÓN MÚLTIPLE: traslada rígidamente todo el grupo (ramales, bajantes,
 *  textos, guías, áreas y cotas) desde sus posiciones originales + delta — cada tipo con su
 *  rama de `origData`. La etiqueta ABSOLUTA desde los originales (no +=) evita el disparo.
 *  Ej: mover 3 ramales y una cota 10 m: todos leen su original y suman el mismo delta. */
export function dragMultiSelect(engine: IPlanoEngineCore, x: number, y: number): void {
  const gesto = engine.multiDrag!;
  const tp = engine.toPlane(x, y);
  const dx = tp.x - gesto.startX;
  const dy = tp.y - gesto.startY;
  let idx: IndicesDelMotor | undefined;
  const previo = indicesPorGesto.get(gesto);
  if (previo && previo.ramales === engine.ramales) idx = previo.idx;
  if (!idx) {
    idx = indicesDeMotor(engine);
    indicesPorGesto.set(gesto, { ramales: engine.ramales, idx });
  }
  const ramalesById = idx.ramales;
  const bajantesById = idx.bajantes;
  const textAnnotsById = idx.textos;
  const guiasById = idx.guias;
  const areasById = idx.areas;
  const cotasById = idx.cotas;
  for (const id of Object.keys(gesto.origData)) {
    const orig = gesto.origData[id];
    if (!orig) continue;
    if (orig.type === 'ramal') {
      const r = ramalesById.get(id);
      if (r) {
        r.pts = (orig.origPts || []).map((p) => [p[0] + dx, p[1] + dy]);
        r.labelX = (orig.origLabelX || 0) + dx;
        r.labelY = (orig.origLabelY || 0) + dy;
        r.labelAngle = orig.origLabelAngle || 0;
        r.totalL = calculateRamalLength(r.pts, engine);
      }
    } else if (orig.type === 'bajante') {
      const b = bajantesById.get(id);
      if (b) {
        b.x = (orig.origX || 0) + dx;
        b.y = (orig.origY || 0) + dy;
        b.labelX = (orig.origLabelX || 0) + dx;
        b.labelY = (orig.origLabelY || 0) + dy;
      }
    } else if (orig.type === 'text') {
      const t = textAnnotsById.get(id);
      if (t) {
        t.x = (orig.origX || 0) + dx;
        t.y = (orig.origY || 0) + dy;
      }
    } else if (orig.type === 'guide') {
      // Guía = UNA entidad: se trasladan TODOS sus vértices.
      const g = guiasById.get(id);
      if (g) {
        g.pts = (orig.origPts || []).map((p) => [p[0] + dx, p[1] + dy]);
      }
    } else if (orig.type === 'area') {
      // ÁREA del grupo: trasladar vértices + etiqueta.
      const a = areasById.get(id);
      if (a) {
        a.pts = (orig.origPts || []).map((p) => [p[0] + dx, p[1] + dy]);
        // Etiqueta ABSOLUTA desde los originales (mismo patrón que la rama ramal):
        // `+= dx` acumulaba el delta TOTAL en cada mousemove y la etiqueta salía
        // disparada fuera del canvas (orig. usuario: "desaparece del todo").
        if (orig.origLabelX != null) a.labelX = orig.origLabelX + dx;
        if (orig.origLabelY != null) a.labelY = orig.origLabelY + dy;
      }
    } else if (orig.type === 'dim') {
      // COTA del grupo: trasladar extremos (origPts = [p1, p2]) + etiqueta si fue arrastrada.
      const dm = cotasById.get(id);
      const op = orig.origPts || [];
      if (dm && op.length >= 2) {
        dm.x1 = op[0][0] + dx;
        dm.y1 = op[0][1] + dy;
        dm.x2 = op[1][0] + dx;
        dm.y2 = op[1][1] + dy;
        if (orig.origLabelX != null) dm.lblX = orig.origLabelX + dx;
        if (orig.origLabelY != null) dm.lblY = orig.origLabelY + dy;
      }
    }
  }
  engine.scheduleRender();
}
