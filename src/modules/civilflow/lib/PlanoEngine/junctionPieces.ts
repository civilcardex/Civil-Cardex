/** Aplicación del corte de una unión en T ya validada: parte el anfitrión, crea la pieza aguas
 *  abajo con caudal (Q (Caudal)) y diámetro acumulados y reasigna bajantes.
 *  Ej: RS1 [[0,0],[100,0]] partido en [50,0] → aguas arriba [[0,0],[50,0]] y pieza nueva desde [50,0]. */

import {
  NETS,
  allocNetNumber,
  allocTributaryNumber,
  rootTributarioLabel,
  relabelTribChain,
  uniqRamalId,
} from './PlanoState.ts';
import type { PlanoRamal, IPlanoEngineCore } from './PlanoState.ts';
import { angleAtHalfLength } from './drawingAngles.ts';
import { REDES_PRESION } from './nodos';
import { conflictoDosEntradas, resolverConflictoSentido } from './reRoot';
import { moveAparatoCount } from '../../utils/syncExtremeAccessory.ts';
import { calculateRamalLength } from './ramalMeasure.ts';
import { _midpoint, maxDiametroLabel, bumpBajanteToMaxRamal } from './drawingUtils.ts';
import { healedPadreId, normalizeTribPadresAtPoint } from './tribParentNormalize';
import { proyectarEnSegmento } from '../shared/geometry.ts';
import type { DatosCorte } from './splitJunctionData.ts';
import { TOL, sameNetGroup } from './junctionCandidates.ts';

/** Aplica el corte `corte` sobre `existing` en el punto `ep`: muta el anfitrión a su porción
 *  aguas arriba y agrega la pieza aguas abajo (`mergesFrom` [anfitrión, entrante]).
 *  Ej: ver cabecera del modulo. */
export function aplicarCorteDeUnion(
  engine: IPlanoEngineCore,
  incoming: PlanoRamal,
  existing: PlanoRamal,
  corte: DatosCorte,
  ep: number[],
): void {
  const { upstreamPts, accUp, far } = corte;
  const downstreamPts = corte.downstreamPts;
  existing.accMed = accUp;
  existing.pts = upstreamPts;
  existing.totalL = calculateRamalLength(existing.pts, engine);
  // Re-centrar la etiqueta de `existing` sobre su cuerpo ahora truncado — antes conservaba
  // el labelX/labelY que tenía para el ramal COMPLETO pre-división, que tras el corte podía
  // quedar fuera (o lejos) del segmento aguas arriba más corto que queda.
  const [existLabelX, existLabelY] = _midpoint(existing.pts);
  existing.labelX = existLabelX;
  existing.labelY = existLabelY;
  if (!existing.labelMoved) existing.labelAngle = angleAtHalfLength(existing.pts);
  // NO fijar accesorioFin aquí — dejar que detectAccesorioTrigger + el modal lo asignen.
  // Fijarlo prematuramente hace que el barrido alreadyResolved se salte el modal por
  // completo, así el usuario nunca puede elegir el tipo real de tee (teeSube, teeBaja, yee,
  // etc.).

  // El UC se acumula en `downstream` (la continuación auto-creada) aquí, incondicionalmente —
  // NO en el ramal que "entra" a la unión. `downstream` es lo que una división POSTERIOR
  // más adelante en la misma línea lee como su propio `existing.uc` de entrada (encadenado
  // hacia adelante cada vez que se dibuja una T nueva); anularlo para AF/AC soltaría en
  // silencio todo el total acumulado de la cadena aguas arriba la próxima vez que la línea
  // se divida. Qué ramal DISPLAYA el número combinado (puede diferir de `downstream`, según
  // la convención AF/AC de "quien entra a la unión") es una preocupación solo de
  // presentación, manejada en las tablas de diseño (waterNetworkRows.ts /
  // WaterNetworkDesign.tsx), no aquí.
  const preSplitExistingUc = existing.uc || 0;
  const preSplitIncomingUc = incoming.uc || 0;

  const farAccesorio = far.accesorio;
  const farDiametro = far.diametro;
  const farAparato = far.aparato;
  const farSifonLabel = far.sifonLabel;
  // Igual que el sifón: la etiqueta Inicio/Final arrastrada por el usuario pertenece al
  // extremo lejano, así que viaja con el tramo aguas abajo al partir la unión.
  const farEtiquetaFin = far.etiquetaFin;
  const farFin = far.fin;
  const accDown = corte.accDown;
  existing.accesorioFin = corte.accesorioFinUnion;
  existing.fin = '';
  existing.diametroFin = '';
  existing.aparatoFin = '';
  existing.sifonLabelFin = undefined;
  existing.extremosEtiquetas = corte.extremosEtiquetasRestantes;

  const netDef = NETS.find((n) => n.id === existing.net);
  const pfx = netDef ? netDef.lbl : 'R';
  const isTrib = existing.tipo === 'tributario';
  // Sanear el padre del existing ANTES de derivar la raíz del downstream: con dibujos
  // legacy (padre stale, p. ej. T1RS2 con padre RS1) el tramo autocreado heredaba el
  // padre podrido y su label salía con la raíz equivocada — el bug reportado 3 veces.
  if (isTrib) {
    const healedPre = healedPadreId(engine.ramales, existing.id);
    if (healedPre && existing.padre !== healedPre) existing.padre = healedPre;
  }
  // Numeración CONTRA LA RAÍZ (ítem 10/2): un tributario cuyo padre es otro tributario se
  // numera contra el ramal raíz con consecutivo global — T5RS1, nunca T1T1RS1. `allocTributaryNumber`
  // ya salta labels existentes, así que el consecutivo no colisiona con los tributarios
  // directos del raíz.
  const rootLabel = isTrib ? rootTributarioLabel(engine.ramales, existing.id) : '';
  const cnt = isTrib
    ? allocTributaryNumber(engine, rootLabel)
    : allocNetNumber(engine, existing.net, 'ramal', (n) =>
        engine.ramales.some((r) => r.id === `${pfx}${n}` || r.label === `${pfx}${n}`),
      );
  const newId = isTrib ? uniqRamalId() : pfx + cnt;
  // Posición/ángulo propios de la etiqueta desde el punto medio del segmento aguas abajo —
  // extender `...existing` solo dejaba la etiqueta en la posición vieja de la porción aguas
  // arriba, aterrizando justo encima de la etiqueta propia (sin cambios) de `existing`, ya
  // que ambos objetos compartían entonces un solo punto.
  const [downLabelX, downLabelY] = _midpoint(downstreamPts);
  const downLabelAngle = angleAtHalfLength(downstreamPts);
  const downstream: PlanoRamal = {
    ...existing,
    id: newId,
    pts: downstreamPts,
    totalL: calculateRamalLength(downstreamPts, engine),
    label: isTrib ? `T${cnt}${rootLabel}` : `${pfx}${cnt}`,
    labelX: downLabelX,
    labelY: downLabelY,
    labelAngle: downLabelAngle,
    // El ramal auto-creado toma el mayor de los dos diámetros que formaron la unión, en
    // todas las redes (incluidas AF/AC/gas) — el tee aguas abajo sigue al ramal más ancho.
    diametro: maxDiametroLabel(existing.diametro, incoming.diametro),
    uc: preSplitExistingUc + preSplitIncomingUc,
    ini: '',
    fin: farFin,
    accesorioInicio: '',
    accesorioFin: farAccesorio || '',
    accMed: accDown,
    diametroInicio: '',
    diametroFin: farDiametro || '',
    aparatoInicio: '',
    aparatoFin: farAparato || '',
    sifonLabelFin: farSifonLabel,
    extremosEtiquetas: farEtiquetaFin ? { fin: farEtiquetaFin } : undefined,
    // El tramo resultante de un split debe ser EDITABLE (mover, etiqueta, etc.) — si hereda
    // `bloqueado:true` (caso tributario, que se crea bloqueado), el usuario no puede mover su
    // etiqueta ni arrastrarlo, solo seleccionarlo. Ítem usuario.
    bloqueado: isTrib ? false : true,
    mergesFrom: [existing.id, incoming.id],
  };
  engine.ramales.push(downstream);
  // El padre real de un tributario que parte a su padre es el ramal AUTO-CREADO
  // (downstream): la unión queda en su nacimiento y es él quien recibe la descarga y
  // acumula el caudal. Sin esto, padre y label seguían apuntando al tramo aguas arriba
  // (T2RS9) aunque el tributario drena al segmento nuevo (RS8) — etiqueta equivocada en
  // el plano (orig. usuario).
  if (incoming.tipo === 'tributario') {
    // Regla del usuario: trib-trib → los PADRES quedan iguales. Si el existing es
    // tributario, el incoming adopta SU padre (no el downstream autocreado); si es un
    // ramal, el padre real es el downstream autocreado que recibe la descarga.
    incoming.padre = isTrib ? existing.padre : downstream.id;
    const rootLbl =
      (isTrib ? rootTributarioLabel(engine.ramales, downstream.id) : '') ||
      downstream.label ||
      downstream.id;
    incoming.label = `T${allocTributaryNumber(engine, rootLbl)}${rootLbl}`;
    // Cadena del incoming con la raíz actual (hijos incluidos).
    relabelTribChain(engine.ramales, incoming.id, (suffix) => allocTributaryNumber(engine, suffix));
    // Regla del usuario: TODOS los tributarios del punto (incluido el downstream recién
    // creado) comparten el padre del primer tributario — cualquier dirección, cualquier
    // estado previo de los padres. El padre se SANEA contra el label (dibujos viejos con
    // padre stale: T1RS2 con padre RS1).
    if (isTrib) {
      const healed = healedPadreId(engine.ramales, existing.id);
      if (healed) {
        existing.padre = healed;
        normalizeTribPadresAtPoint(engine, ep, healed, existing.net, sameNetGroup, TOL);
      }
    }
  }
  if (farAparato && engine._loadedPlanId != null) {
    moveAparatoCount(existing.net, existing.id, newId, engine._loadedPlanId, farAparato);
  }
  // SPLIT + BAJANTE: asocia automáticamente al nuevo ramal aguas abajo para que no aparezca verde
  // y quede checkeado en ambas secciones (ramal: bajantes asociados / bajante: ramales asociados)
  // Se basa en topología: si el bajante estaba en existing o está geométricamente sobre el tramo aguas abajo
  const TOL_B = 2.0;
  const distToSeg = (pts: number[][], bx: number, by: number): number => {
    let min = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const A = pts[i];
      const pr = proyectarEnSegmento([bx, by], A, pts[i + 1]);
      min = Math.min(min, pr ? pr.dist : Math.hypot(bx - A[0], by - A[1]));
    }
    min = Math.min(min, Math.hypot(bx - pts[0][0], by - pts[0][1]));
    const last = pts[pts.length - 1];
    min = Math.min(min, Math.hypot(bx - last[0], by - last[1]));
    return min;
  };
  for (const b of engine.bajantes) {
    if (b.net !== existing.net) continue;
    const wasOnExisting = !!b.recibeDeIds?.includes(existing.id);
    const nearDown = distToSeg(downstream.pts, b.x, b.y) < TOL_B;
    const nearExist = distToSeg(existing.pts, b.x, b.y) < TOL_B;
    // si estaba en existing o está geométricamente sobre el nuevo aguas abajo, mover a downstream
    if (wasOnExisting || (nearDown && !nearExist)) {
      const targetId = downstream.id;
      b.recibeDeIds = (b.recibeDeIds || []).filter(
        (id) => id !== existing.id && id !== downstream.id,
      );
      if (!b.recibeDeIds.includes(targetId)) b.recibeDeIds.push(targetId);
    } else if (nearExist && !nearDown) {
      // queda en existing (upstream) — limpiar posible duplicado en downstream
      b.recibeDeIds = (b.recibeDeIds || []).filter((id) => id !== downstream.id);
    }
  }
  // El downstream nace con el mayor diámetro de la unión: los bajantes que quedaron
  // asociados a él suben a ese piso si estaban por debajo (misma regla de asociación).
  for (const b of engine.bajantes) {
    if (
      (b.tipo === 'bajante' || b.tipo === 'montante') &&
      (b.recibeDeIds || []).includes(downstream.id)
    ) {
      const bumped = bumpBajanteToMaxRamal(engine.ramales, b.recibeDeIds, b.dNominal || '');
      if (bumped) b.dNominal = bumped;
    }
  }
  // ── Re-enraizamiento automático (docx fase 2, reglas 1-5) ──
  // Si el entrante quedó ENTRANDO a la tee (2 entradas), corrige el sentido solo:
  // invertir el nuevo / re-enraizar el existente. Undo agrupado, aviso no bloqueante.
  if (
    REDES_PRESION.has(incoming.net || '') &&
    incoming.net !== 'rci' &&
    conflictoDosEntradas(engine, ep, incoming, incoming.net || '')
  ) {
    void resolverConflictoSentido(engine, ep, incoming, existing, async () => {
      // Regla 5 (sin datos para decidir): conservador — invertir el tramo nuevo.
      engine.triggerAlert(
        'Sentido del tramo nuevo',
        'El tramo entró a la tee sin poder determinar el sentido. Se invirtió el NUEVO; si era al revés, usa "Invertir dirección" en el menú del tramo.',
      );
      return 'nuevo';
    });
  }
}
