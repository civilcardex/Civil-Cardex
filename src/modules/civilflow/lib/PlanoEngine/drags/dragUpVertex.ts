/**
 * Soltar el arrastre de un VÉRTICE de ramal (dragVertex lo movió): valida ángulos (con
 * rotación de rescate al pegar sobre bajante), padre correcto, dirección de flujo, split en T
 * y asociación a bajantes — cada rechazo revierte con los backups (contrato down→up:
 * _dragBackupPts/_dragLinkedBackupPts los escribe el MOUSE DOWN con structuredClone y aquí
 * solo se consumen). Extraído verbatim de handleDragUp.ts.
 * Ej: soltar el extremo dentro de un bajante escribe recibeDeIds/alimentaIds con rollback.
 */
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';
import {
  autoSplitJunctionAndSumFlow,
  checkRamalAnglesExcludingConnections,
  puntoEnCaja,
} from '../PlanoEngineDrawing.ts';
import { asociarRamalABajantes } from '../drawingUtils.ts';
import { dragFlowCheck, draggedOntoWrongPadre, tryRotateToValidAngle } from './dragValidation.ts';
import { checkAccesorioTrigger } from './dragUpRamalBody.ts';
import { renumeraRociadores } from '../RCIAutoDraw.ts';
import { reanclarExtremosAlCuerpo, tocaCuerpoAjeno } from './dragUpReanchor.ts';
import { mergeExtensionPorExtremoConFallback } from '../finishRamalMergeExtreme.ts';
import { clasificarUnionesRci } from '../intersectionTrim.ts';
import { aplicarUnionesRci } from '../rciTeeDecision.ts';
import { distToPolyline, proyectarEnSegmento } from '../../shared/geometry.ts';

/** Vértice soltado: cadena de validaciones en orden — ángulos (primaryOk/linkedOk, con
 *  excepción de llegada a caja) → padre → flujo → autoSplit → asociación a bajantes. */
export function dragUpVertex(engine: IPlanoEngineCore): void {
  if (!engine.ptDrag) return;
  const rId = engine.ptDrag.id;
  const linkedPts = engine.ptDrag.linkedPts;
  const ptIdx = engine.ptDrag.ptIdx;
  engine.ptDrag = null;
  engine._markDirty();
  const ram = engine.ramales.find((r) => r.id === rId);
  /* ROCIADOR ARRastrado (ped. usuario 2026-11-13): un vértice interior con rociador rci se
   * PROYECTA al eje del ramal (queda sobre su polilínea). La separación S ya NO revierte el
   * arrastre (ped. usuario 2026-12-03): se verifica para todo el proyecto al «Cerrar dibujo». */
  const idxV = ptIdx;
  const accV = ram?.accMed?.[`accMed${idxV}`];
  if (
    ram &&
    ram.net === 'rci' &&
    accV &&
    /rociador/i.test(accV) &&
    idxV > 0 &&
    idxV < ram.pts.length - 1 &&
    engine._dragBackupPts
  ) {
    // Proyectar al punto más cercano del cuerpo COMPLETO del ramal (ped. usuario 2026-11-20:
    // el clamp a los 2 segmentos adyacentes bloqueaba pasar las posiciones de rociadores ya
    // borrados — sus vértices quedan huérfanos en pts).
    let mejor: number[] | null = null;
    let mejorD = Infinity;
    for (let i = 0; i < ram.pts.length - 1; i++) {
      const pr = proyectarEnSegmento(
        [ram.pts[idxV][0], ram.pts[idxV][1]],
        ram.pts[i],
        ram.pts[i + 1],
      );
      if (pr && pr.dist < mejorD) {
        mejorD = pr.dist;
        mejor = [pr.x, pr.y];
      }
    }
    if (mejor) ram.pts[idxV] = mejor;
    engine._dragBackupPts = null;
    engine._dragBackupAccMed = null;
    renumeraRociadores(engine);
    engine._markDirty();
    engine.render();
    return;
  }
  const linkedRamales = (linkedPts || [])
    .map((l) => engine.ramales.find((r) => r.id === l.id))
    .filter((r): r is PlanoRamal => !!r);

  // El par san/vent de un codo reventilado debe revertirse junto — si solo se revierte un lado,
  // el arrastre dejaría la unión partida en vez de simplemente deshecha.
  // Bug #7: excluir segmentos de conexión (extremo que toca otro ramal/bajante) — su ángulo
  // lo dicta la geometría existente, no la cuadrícula.
  const primaryOk = ram ? checkRamalAnglesExcludingConnections(engine, ram) : true;
  const linkedOk = linkedRamales.every((r) => checkRamalAnglesExcludingConnections(engine, r));

  // Entrada a caja (orig. usuario): el ángulo de llegada lo dicta la caja, no la
  // cuadrícula — si el extremo arrastrado cayó dentro de una caja de la red, NO se valida
  // por ángulo (sin alerta ni rollback); el flujo y el split sí se validan abajo.
  const droppedInCaja = ram ? puntoEnCaja(engine, ram.pts[ptIdx], ram.net) : false;
  /* Un extremo apoyado en el CUERPO de otro ramal (T que se acaba de formar) tiene el
   * ángulo dictado por ese cuerpo, igual que una llegada a bajante: no se revierte
   * por ángulo (se reancla exacto abajo y el split hace la unión). */
  const droppedOnBody = ram ? tocaCuerpoAjeno(engine, ram, ram.pts[ptIdx]) : false;
  /* Igual si el extremo quedó sobre la PUNTA de otro ramal (fusión al soltar): su
   * ángulo ya lo validó la fusión (quiebre acomodado) y las desviaciones previas del
   * trazo no deben revertir el arrastre con alerta (orig. usuario 2026-12-10).
   * Alcance de las excepciones: solo el EXTREMO arrastrado y solo en rci (la T y la
   * fusión son de rci) — un vértice interior sanitario cerca de otra tubería NO es
   * una conexión y su ángulo sí se valida. Y ninguna excepción cubre a los ramales
   * enlazados: si uno quedó inválido, el arrastre se revierte igual. */
  const droppedOnTip =
    !!ram &&
    engine.ramales.some(
      (o) =>
        o.id !== ram.id &&
        o.net === ram.net &&
        o.pts?.length >= 2 &&
        [o.pts[0], o.pts.at(-1)!].some(
          (ep) =>
            Math.hypot(ep[0] - ram.pts[ptIdx][0], ep[1] - ram.pts[ptIdx][1]) <=
            Math.max(0.5, 20 / (engine.zoom || 1)),
        ),
    );
  const esExtremoArrastrado = !!ram && (ptIdx === 0 || ptIdx === ram.pts.length - 1);
  const excepcionConexion =
    esExtremoArrastrado && !!ram && ram.net === 'rci' && (droppedOnBody || droppedOnTip);
  const excepcionCaja = esExtremoArrastrado && droppedInCaja;
  const primarioBloqueado = !!ram && !primaryOk && !excepcionConexion && !excepcionCaja;
  if (ram && (primarioBloqueado || !linkedOk)) {
    // Un arrastre de extremo que se PEGÓ sobre un bajante (handleDragMove fija el punto
    // exactamente sobre el bajante) no debe revertirse — perder la conexión que el usuario
    // acaba de hacer es peor que perder el punto exacto del cursor. Se rota el ramal alrededor
    // del bajante (que queda fijo) hasta el ángulo válido más cercano. La rotación es rígida,
    // así que solo arregla violaciones absolutas de paso de segmento; las violaciones de giro
    // interno siguen revirtiéndose abajo.
    const rotatedOk = tryRotateToValidAngle(engine, ram, ptIdx, linkedOk);
    if (rotatedOk) {
      engine._dragBackupPts = null;
      engine._dragLinkedBackupPts = null;
      engine._markDirty();
      engine.render();
    } else {
      engine.triggerAlert(
        'Ángulo no recomendado',
        ram.net === 'san' || ram.net === 'll'
          ? 'Las redes sanitarias y de lluvias solo permiten ángulos de 45°. Usar línea guía para ajustar ángulo.'
          : 'Esta red debe diseñarse con ángulos de 45° o 90°. Usar línea guía para ajustar ángulo.',
      );
      if (engine._dragBackupPts) {
        ram.pts = engine._dragBackupPts;
        engine._dragBackupPts = null;
      }
      const linkedBackups = engine._dragLinkedBackupPts;
      if (linkedBackups) {
        for (const r of linkedRamales) {
          if (linkedBackups[r.id]) r.pts = linkedBackups[r.id];
        }
      }
      engine._dragLinkedBackupPts = null;
      engine._markDirty();
      engine.render();
    }
  } else if (ram && ram.tipo === 'tributario' && draggedOntoWrongPadre(engine, ram)) {
    // Advertencia "Ramal padre incorrecto" inhabilitada — se permite el movimiento, pero la
    // dirección de flujo SÍ se valida: trib→ramal y trib→trib como ramal→ramal (orig. usuario).
    const flowErr = dragFlowCheck(engine, ram, linkedRamales);
    if (flowErr) {
      engine.triggerAlert('Dirección de flujo incorrecta', flowErr);
      if (engine._dragBackupPts) {
        ram.pts = engine._dragBackupPts;
        engine._dragBackupPts = null;
      }
      const linkedBackups = engine._dragLinkedBackupPts;
      if (linkedBackups) {
        for (const r of linkedRamales) {
          if (linkedBackups[r.id]) r.pts = linkedBackups[r.id];
        }
      }
      engine._dragLinkedBackupPts = null;
      engine._markDirty();
      engine.render();
    } else {
      engine._dragLinkedBackupPts = null;
      engine._markDirty();
      engine.render();
    }
  } else {
    const flowErr = ram ? dragFlowCheck(engine, ram, linkedRamales) : null;
    if (ram && flowErr) {
      engine.triggerAlert('Dirección de flujo incorrecta', flowErr);
      if (engine._dragBackupPts) {
        ram.pts = engine._dragBackupPts;
        engine._dragBackupPts = null;
      }
      const linkedBackups = engine._dragLinkedBackupPts;
      if (linkedBackups) {
        for (const r of linkedRamales) {
          if (linkedBackups[r.id]) r.pts = linkedBackups[r.id];
        }
      }
      engine._dragLinkedBackupPts = null;
      engine._markDirty();
      engine.render();
    } else {
      /* Fusión por extremo al soltar (rci): si el extremo arrastrado quedó junto a la
       * punta libre de otro ramal (y no sobre su cuerpo), se fusionan en uno solo —
       * antes el arrastre nunca fusionaba, solo conectaba como ramal separado
       * (ped. usuario 2026-12-10). Una llegada SOBRE el cuerpo a 10 px del extremo
       * sigue siendo tee (autoSplit abajo), no fusión. */
      if (ram && ram.net === 'rci' && !linkedRamales.length) {
        const pxPorM =
          ram.totalL && ram.totalL > 0
            ? ram.pts.reduce(
                (s, p, i) =>
                  i === 0
                    ? 0
                    : s + Math.hypot(p[0] - ram!.pts[i - 1][0], p[1] - ram!.pts[i - 1][1]),
                0,
              ) / ram.totalL
            : 0;
        const tolFin = Math.max(0.5, 30 / (engine.zoom || 1), 0.3 * pxPorM);
        const cercaPunta = engine.ramales.some(
          (o) =>
            o.id !== ram.id &&
            o.net === ram.net &&
            !!o.pts &&
            o.pts.length >= 2 &&
            [o.pts[0], o.pts.at(-1)!].some((ep) =>
              [ram.pts[0], ram.pts.at(-1)!].some((np) => {
                const d = Math.hypot(ep[0] - np[0], ep[1] - np[1]);
                return d <= tolFin && (d < 0.5 || distToPolyline(np, o.pts!) > 0.5);
              }),
            ),
        );
        if (cercaPunta) {
          const idxRam = engine.ramales.indexOf(ram);
          /* Copia de los extremos ANTES de retirar el ramal entrante: la fusión
           * construye el extremo superviviente desde los datos de origen
           * (accesorioFin, diámetros, etiquetas), no desde lo que quede. */
          const copiaEntrante = { ...ram, id: '' } as never;
          engine.ramales.splice(idxRam, 1);
          const fusiono = mergeExtensionPorExtremoConFallback(engine, copiaEntrante);
          if (fusiono) {
            engine._dragBackupPts = null;
            engine._dragLinkedBackupPts = null;
            const extendido = engine.ramales.find((r) => r.id === engine.selId);
            /* El tramo fusionado se parte en cada lateral que cruza (como en la
             * creación normal): queda un ramal por tramo y el último fusionado. */
            if (extendido) {
              const uniones = clasificarUnionesRci(
                extendido,
                engine.ramales,
                (p) => puntoEnCaja(engine, p, 'rci'),
                Math.max(0.5, 20 / (engine.zoom || 1)),
              );
              aplicarUnionesRci(engine, extendido, uniones);
            }
            engine._markDirty();
            engine.render();
            return;
          }
          engine.ramales.splice(idxRam, 0, ram);
        }
      }
      /* Sin fusión: la reancla apoya el extremo SOBRE EL QUE SE SOLTÓ sobre el cuerpo
       * si quedó a pocos px (la T se forma en el autoSplit de abajo) — solo ese
       * extremo: el opuesto no se edita y no debe moverse. Va DESPUÉS de la fusión,
       * como en finishRamal (merge primero, ajuste después). */
      if (ram) reanclarExtremosAlCuerpo(engine, ram, ptIdx);
      const blocked = ram ? autoSplitJunctionAndSumFlow(engine, ram) : false;
      if (ram && blocked) {
        // Conexión bloqueada (a tributario): revertir el arrastre como el caso de flujo.
        if (engine._dragBackupPts) {
          ram.pts = engine._dragBackupPts;
          engine._dragBackupPts = null;
        }
        const linkedBackups = engine._dragLinkedBackupPts;
        if (linkedBackups) {
          for (const r of linkedRamales) {
            if (linkedBackups[r.id]) r.pts = linkedBackups[r.id];
          }
        }
        engine._dragLinkedBackupPts = null;
        engine._markDirty();
        engine.render();
      } else {
        // Soltar un extremo SOBRE un bajante asocia igual que dibujarlo ahí
        // (recibeDeIds/alimentaIds + ini/fin) — antes el trazo quedaba visualmente
        // conectado pero suelto (sin checks en paneles, sin UDs heredadas, sin espejo
        // de salida). La guard central puede rechazar (tope/red): se revierte el
        // arrastre como los demás casos. Un extremo que YA estaba asociado (suelto
        // dentro de la caja del símbolo) no se duplica: asociar salta los ya escritos.
        const assocBajs = new Map(
          engine.bajantes.map((b) => [
            b.id,
            {
              recibe: [...(b.recibeDeIds || [])],
              alimenta: [...(b.alimentaIds || [])],
              dNominal: b.dNominal || '',
            },
          ]),
        );
        const assocR = ram ? { ini: ram.ini, fin: ram.fin, diametro: ram.diametro } : null;
        const assoc = ram
          ? asociarRamalABajantes(engine, ram, false)
          : { rejected: false as const, alert: undefined };
        if (assoc.alert) engine.triggerAlert(assoc.alert.title, assoc.alert.msg);
        if (assoc.rejected && ram && assocR) {
          for (const b of engine.bajantes) {
            const s = assocBajs.get(b.id);
            if (!s) continue;
            b.recibeDeIds = s.recibe;
            b.alimentaIds = s.alimenta;
            b.dNominal = s.dNominal;
          }
          ram.ini = assocR.ini;
          ram.fin = assocR.fin;
          ram.diametro = assocR.diametro;
          if (engine._dragBackupPts) {
            ram.pts = engine._dragBackupPts;
            engine._dragBackupPts = null;
          }
          engine._markDirty();
          engine.render();
        } else {
          engine._dragLinkedBackupPts = null;
          if (ram) checkAccesorioTrigger(engine, ram.id);
        }
      }
    }
  }
}
