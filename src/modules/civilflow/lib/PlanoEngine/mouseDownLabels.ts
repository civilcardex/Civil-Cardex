import { ensureActiveNet, type IPlanoEngineCore } from './PlanoState.ts';
import { pointInLabelBox } from './HitTester.ts';

/** Busca la etiqueta y conserva el aviso que interrumpe el clic si la red no está habilitada. */
export function etiquetaBajanteEn(engine: IPlanoEngineCore, x: number, y: number) {
  // PRIMERO: revisar todas las etiquetas de bajante — simple, sin juegos de prioridad
  let labelBest: { id: string; x: number; y: number; isParent: boolean } | null = null;
  let labelBestDist = Infinity;
  for (const b of engine.bajantes) {
    if (engine.nivelActual && b.pisoBase !== engine.nivelActual.label) continue;
    const lx = b.labelX ?? b.x;
    const ly = b.labelY ?? b.y + 20;
    const lPos = engine.toCvs(lx, ly);
    const d = Math.hypot(x - lPos.x, y - lPos.y);
    if (d < 30) {
      if (ensureActiveNet(engine, b.net)) return 'redInactiva' as const;
      const isParent = b.pisoBase === engine.nivelActual?.label;
      if (
        !labelBest ||
        (isParent && !labelBest.isParent) ||
        (isParent === labelBest.isParent && d < labelBestDist)
      ) {
        labelBest = { id: b.id, x: x - lPos.x, y: y - lPos.y, isParent };
        labelBestDist = d;
      }
    }
  }
  return labelBest;
}

/** Busca la etiqueta de ramal más cercana que contiene el punto del clic. */
export function cajaEtiquetaRamalEn(engine: IPlanoEngineCore, x: number, y: number) {
  // Clic sobre el CUERPO (interior del trazo) de un ramal: ese dueño es el target real — el
  // arrastre de etiqueta de OTRO ramal cuya caja quedó encima por casualidad debe ceder.
  // EXCEPCIÓN (orig. usuario: la etiqueta de T4RAC3 sobre el trazo vertical de T2RAC3 no se
  // podía mover): si el clic cae DENTRO del _labelBox de un ramal, esa etiqueta GANA aunque
  // el punto toque el cuerpo de otro trazo — la caja es un blanco deliberado. El filtro del
  // dueño del cuerpo solo arbitra el fallback por cercanía (12px).
  let boxHit: { r: (typeof engine.ramales)[number]; dist: number } | null = null;
  for (const r of engine.ramales) {
    // Red oculta = no seleccionable (misma regla de los hit-tests): sin este filtro la
    // etiqueta de un ramal oculto se podía seleccionar y arrastrar.
    if (engine._hiddenNets.has(r.net)) continue;
    // Caja con centro no finito (label sin labelX/Y): el punto-en-caja daría falsos y el
    // arrastre nacería con offsets NaN — se salta como si no hubiera caja.
    if (!r._labelBox || !Number.isFinite(r.labelX) || !Number.isFinite(r.labelY)) continue;
    if (!pointInLabelBox(x, y, r._labelBox)) continue;
    // Distancia al CENTRO PINTADO (la caja), no a labelX/labelY: con el des-tapado el sitio
    // elegido ya no se guarda, así que la etiqueta puede estar desplazada en pantalla.
    const lPos0 = { x: r._labelBox.cx, y: r._labelBox.cy };
    const d0 = Math.hypot(x - lPos0.x, y - lPos0.y);
    if (!boxHit || d0 < boxHit.dist) boxHit = { r, dist: d0 };
  }
  return boxHit;
}
