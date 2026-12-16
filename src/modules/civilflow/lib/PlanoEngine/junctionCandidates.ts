/** Búsqueda del anfitrión de una unión en T: ancla la punta, enumera extremos y valida cada
 *  candidato sin partir nada; el corte lo aplica junctionPieces.
 *  Ej: entrante sobre [[0,0],[100,0]] en [50,0] → candidato de corte en el segmento 0. */

import type { PlanoRamal, IPlanoEngineCore } from './PlanoState.ts';
import { junctionHasIncomingFlow, junctionHasOutgoingFlow } from '../../utils/flowDirection.ts';
import { ramalFlowDirectionCheck } from './drawingFlow.ts';
import { selectJunctionHost, type JunctionHostDecision } from './junctionHost.ts';

/** Tolerancia de contacto de las uniones (px de plano). */
export const TOL = 0.5;

/** ¿Dos redes son la misma o el grupo san (Sanitaria) + vent (Ventilacion), que comparte uniones?
 *  Ej: ('san','vent') -> true; ('af','san') -> false. */
export function sameNetGroup(a: string, b: string): boolean {
  return a === b || ((a === 'san' || a === 'vent') && (b === 'san' || b === 'vent'));
}

/** Resuelve el ancla de una tee ya clasificada (rci (Red Contra Incendio)): proyecta el punto sobre
 *  el tronco y apoya la punta del entrante solo si quedó corrida (>0,5 px) y a ≤ tolSnap del punto.
 *  Ej: tronco [[0,0],[100,0]], tee en [50,2] → la punta [50,2] pasa a [50,0]. */
export function anclarPuntaDeTee(
  engine: IPlanoEngineCore,
  incoming: PlanoRamal,
  tee: { tronco: { id: string }; punto: number[]; vertice: number | null; segmento: number },
): number[][] {
  const troncoRam = engine.ramales.find((r) => r.id === tee.tronco.id);
  const tolSnap = Math.max(TOL, 20 / (engine.zoom || 1));
  let q: number[] | null = null;
  if (troncoRam?.pts) {
    if (tee.vertice != null && troncoRam.pts[tee.vertice]) {
      q = [...troncoRam.pts[tee.vertice]];
    } else {
      const a = troncoRam.pts[tee.segmento];
      const b = troncoRam.pts[tee.segmento + 1];
      if (a && b) {
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const lenSq = dx * dx + dy * dy;
        if (lenSq > 1e-12) {
          const t = Math.max(
            0,
            Math.min(1, ((tee.punto[0] - a[0]) * dx + (tee.punto[1] - a[1]) * dy) / lenSq),
          );
          q = [a[0] + t * dx, a[1] + t * dy];
        }
      }
    }
  }
  if (!q) return [tee.punto];
  /* Solo se apoya la punta cuando quedó corrida de verdad (>0,5 px): una punta ya
   * a <0,5 px del vértice/proyección NO se mueve (doctrina ROCE: el tronco se
   * desplazó para pasar por ella, no al revés). */
  for (const iEnd of [0, incoming.pts.length - 1]) {
    const pEnd = incoming.pts[iEnd];
    const dQ = Math.hypot(pEnd[0] - q[0], pEnd[1] - q[1]);
    const dPunto = Math.hypot(pEnd[0] - tee.punto[0], pEnd[1] - tee.punto[1]);
    if (dQ > TOL && dPunto <= tolSnap) incoming.pts[iEnd] = [...q];
  }
  return [q];
}

/** Extremos a unir del entrante: el ancla de la tee clasificada o sus dos puntas.
 *  Ej: sin tee, pts [[0,0],[9,9]] -> [[0,0],[9,9]]. */
export function endpointsDeUnion(
  engine: IPlanoEngineCore,
  incoming: PlanoRamal,
  tee?: { tronco: { id: string }; punto: number[]; vertice: number | null; segmento: number },
): number[][] {
  return tee
    ? anclarPuntaDeTee(engine, incoming, tee)
    : [incoming.pts[0], incoming.pts[incoming.pts.length - 1]];
}

/** Pide el siguiente anfitrión para `ep` saltando los ya descartados, sin mutar nada.
 *  Ej: con el primer tronco excluido, devuelve el segundo candidato válido. */
export function seleccionarAnfitrion(
  engine: IPlanoEngineCore,
  incoming: PlanoRamal,
  ep: number[],
  tee:
    | { tronco: { id: string }; punto: number[]; vertice: number | null; segmento: number }
    | undefined,
  admitirVerticeRecto: boolean,
  excluidos: ReadonlySet<string>,
): JunctionHostDecision | null {
  return selectJunctionHost({
    ramales: engine.ramales,
    entrante: incoming,
    punto: ep,
    anclaForzada: tee
      ? { troncoId: tee.tronco.id, vertice: tee.vertice, segmento: tee.segmento }
      : null,
    admitirVerticeRecto,
    excluidos,
  });
}

/** Resultado de validar un candidato de corte: seguir buscando, abortar la union o aplicar el corte.
 *  Ej: flujo contrario en san (Sanitaria) -> 'descartado'. */
export type ResultadoValidacionCorte = 'ok' | 'descartado' | 'bloqueado';

/** Valida un candidato de corte en orden: flujo san (Sanitaria)/ll (Lluvias)/vent (Ventilacion),
 *  salida/entrada en af (Agua Fria)/ac (Agua Caliente)/gas y padre del tributario. Muta solo
 *  `_tribReversed` del entrante cuando el candidato pasa. Ej: ramal sobre tributario -> 'bloqueado'. */
export function validarCandidatoDeCorte(
  engine: IPlanoEngineCore,
  incoming: PlanoRamal,
  existing: PlanoRamal,
  ep: number[],
  segIdx: number,
  vieneDeGuia: boolean,
  excluidos: Set<string>,
): ResultadoValidacionCorte {
  if (incoming.net === 'san' || incoming.net === 'll' || incoming.net === 'vent') {
    // Cuando el incoming aterriza a mitad de cuerpo de `existing` (segIdx >= 0), es un SPLIT
    // de unión: la dirección del incoming se auto-orienta en el split de abajo (misma
    // convención que af/ac/gas) y el ramal se parte en dos — el check de flujo san no
    // aplica aquí. Sin esto, dibujar un ramal/tributario sobre el cuerpo de otro en san se
    // bloqueaba con "Dirección de flujo incorrecta" y el split nunca ocurría (bug: no se
    // partían). Lo mismo para trib-trib (id. comentario previo).
    const isSplitBody = segIdx >= 0;
    // Tributario que aterriza a CUERPO ajeno: se auto-orienta al partir el trazo abajo
    // (semántica de arrastre/adopción, tests de cadenas trib-trib). El bloqueo de
    // contrarias para tributarios aplica en la CREACIÓN (finishRamal) y en los re-anclajes
    // de arrastre vía dragFlowCheck. Excepción guía: resolveRamalEndsFromGuide ya orientó
    // el trazo drenando hacia el cruce.
    const skipSplitFlow =
      (isSplitBody && incoming.tipo === 'tributario') || (isSplitBody && vieneDeGuia);
    const flowErr = skipSplitFlow ? null : ramalFlowDirectionCheck(engine, incoming, [], TOL);
    if (flowErr) {
      // Sin auto-orientación: una conexión san/ll/vent con dirección de flujo distinta a la
      // del ramal principal se bloquea con alerta. La única auto-orientación permitida ocurre
      // al CREAR tributarios (apuntan a la unión) — nunca al conectar un ramal ya dibujado.
      engine.triggerAlert('Dirección de flujo incorrecta', flowErr);
      excluidos.add(existing.id);
      return 'descartado';
    }
  } else if (
    (incoming.net === 'af' || incoming.net === 'ac' || incoming.net === 'gas') &&
    !junctionHasOutgoingFlow(engine.ramales, incoming.net, ep, TOL)
  ) {
    engine.triggerAlert(
      'Conexión sin salida',
      'Toda conexión en esta red debe tener al menos un ramal con dirección de flujo saliendo de ella.',
    );
    excluidos.add(existing.id);
    return 'descartado';
  }
  // 'Conexión sin entrada' RETIRADA del split (orig. usuario: aparatos con flechas
  // hacia sus extremos = ninguna pieza ENTRA a la T, y bloquear el split impedía
  // propagar hacia el rack). La unión se forma igual; la coherencia hidráulica queda
  // como aviso de estado, sin bloquear.
  if (
    (incoming.net === 'af' || incoming.net === 'ac' || incoming.net === 'gas') &&
    !junctionHasIncomingFlow(engine.ramales, incoming.net, ep, TOL)
  ) {
    engine._emitStatus('T sin ramal entrante — revisa las direcciones de flujo de los aparatos.');
  }
  // Un tributario que llega a una unión T/Y a mitad de cuerpo de un ramal distinto a su
  // padre seleccionado es exactamente el mismo caso de "ramal equivocado" que handleLineDown
  // ya bloquea con modal cuando ocurre en un vértice — esta es la misma violación cayendo
  // sobre el CUERPO de un ramal, y esta función corre incondicionalmente para toda red/tipo,
  // así que sin esto dividía y fusionaba el flujo en silencio con cualquier ramal que el
  // tributario tocara, sin alerta alguna.
  if (incoming.tipo === 'tributario') {
    // Excepción AC/AF/gas (ítem 7): un tributario que aterriza a mitad de cuerpo sobre OTRO
    // tributario que comparte el mismo padre seleccionado está permitido — sin esto, este
    // chequeo (que solo sabe comparar contra el id del ramal padre real) disparaba antes de
    // llegar al manejo tributario-a-tributario de abajo, bloqueando una unión del mismo
    // padre perfectamente válida.
    const tribToTribOk = existing.tipo === 'tributario';
    // Un tributario creado desde LÍNEA GUÍA ya lleva su padre fijado al ramal que cruza
    // (buildTribFromGuide) — no debe bloquearse por tocar otro ramal en el mismo punto
    // (orig. #5). Solo el dibujo manual con padre seleccionado en la barra valida contra él.
    if (incoming.padre && existing.id !== incoming.padre && !tribToTribOk && !vieneDeGuia) {
      // Advertencia "Ramal padre incorrecto" inhabilitada — la conexión sigue sin bloquearse.
      excluidos.add(existing.id);
      return 'descartado';
    }
    // Ítem 4: los tributarios san/ll se unen al camino af/ac/gas — llegan a su propio padre a
    // mitad de cuerpo y lo DIVIDEN: una tee física (el segmento aguas arriba del padre se
    // queda, un ramal nuevo aguas abajo continúa el recorrido, y el tributario se une en el
    // punto, acumulando su UC/UD en el downstream). Antes san/vent/ll se unían tal cual (sin
    // mergesFrom, sin acumular UC/UD). Vent conserva ese comportamiento viejo: un tributario
    // de ventilación no acumula UC aguas abajo (el cómputo de accesorios san ya detecta las
    // uniones reventilado geométricamente). La excepción tribToTribOk (tributario-a-tributario
    // del mismo padre) sigue siendo solo af/ac/gas; en san/ll una unión tributario→tributario
    // se queda como unión simple (el bloque `existing.tipo === 'tributario'` de abajo hace
    // continue).
    if (existing.net === 'vent') {
      excluidos.add(existing.id);
      return 'descartado';
    }
  }
  // Un tributario tampoco puede ser un TRONCO — un ramal principal que cae a mitad de cuerpo
  // sobre un tributario no debe dividirlo. Sin esto, la división de abajo produce un ramal
  // `downstream` que extiende `...existing` (incluido `existing.tipo`) tal cual, así que
  // hereda en silencio `tipo: 'tributario'` cargando UC/UD reales fusionados — esa fuente de
  // fusión mal etiquetada se filtra después por todos los filtros de tributario (tablas de
  // diseño, columna "Otros Ramales").
  if (existing.tipo === 'tributario') {
    // Los ramales no se conectan a tributarios: un ramal principal que cae a mitad de
    // cuerpo sobre un tributario debe bloquearse con alerta (antes continuaba en silencio,
    // y la división heredaba `tipo: 'tributario'` cargando UC/UD fusionados mal etiquetados).
    // Retorno bloqueado: el caller revierte/retira el ramal (punto sin mutaciones aún).
    // rci no lo bloquea: sus trazos son todos tramos y el extractor ordena por conexiones.
    if (incoming.tipo === 'ramal' && incoming.net !== 'rci') {
      engine.triggerAlert('Conexión no permitida', 'Los ramales no se conectan a tributarios.');
      return 'bloqueado';
    }
    // Tributario-a-tributario (ítem 7/2/3): permitido en cualquier red y sin exigir el mismo
    // ramal padre. Un tributario SÍ puede partir (splitear) a otro tributario: el tramo que
    // cae a mitad de cuerpo del tributario existente lo divide igual que un ramal, creando
    // el `downstream` correspondiente. No cortamos aquí — dejamos fluir al split de abajo,
    // que adopta padres/re-etiqueta UNA sola vez (regla usuario: todos comparten la raíz).
  }

  // Las uniones entre redes san↔vent a mitad de cuerpo NO deben dividir el ramal existente.
  // Ambas subredes comparten el mismo grupo de nodos, así que las conexiones parecen uniones
  // de la misma red, pero un ramal san cayendo a mitad de cuerpo sobre uno de vent (o al
  // revés) es un cruce normal, no una confluencia de flujo — renderNetCrossings.ts dibuja el
  // cruce visual.
  if (existing.net !== incoming.net) {
    excluidos.add(existing.id);
    return 'descartado';
  }

  // AC/AF/gas: la cola de la flecha del tributario siempre apunta hacia la unión que se
  // acaba de crear (fluye DESDE la T hacia el aparato) — convención fija, nunca editable por
  // el usuario después (ver el gating del botón "Invertir dirección de flujo" en
  // DrawingElementContextMenu.tsx). Al llegar aquí, `incoming.tipo === 'tributario'`
  // garantiza que esto es la división real tributario-contra-su-padre en af/ac/gas (los
  // demás casos de tributario ya hicieron `continue` más arriba). `existing`/`downstream`
  // (la misma línea partida en dos) siempre se reparten exactamente 1 entrada + 1 salida
  // entre ellos mientras no se toquen sus flags por separado, así que fijar la salida del
  // tributario aquí basta para garantizar la unión de "2 salidas + 1 entrada" sin validación
  // adicional en el momento de crearla.
  if (incoming.tipo === 'tributario' && incoming.net !== 'rci') {
    const epIsStart = Math.hypot(incoming.pts[0][0] - ep[0], incoming.pts[0][1] - ep[1]) < TOL;
    // La convención de la punta de flecha difiere según la red: af/ac/gas fluyen DESDE la
    // unión hacia el aparato (flecha en el extremo libre); san/ll drenan HACIA la unión
    // (flecha apuntando a la unión, igual que en finishRamal y en la creación desde línea
    // guía). Vent sigue el patrón af/ac/gas (se aleja de la unión).
    incoming._tribReversed =
      incoming.net === 'san' || incoming.net === 'll' ? epIsStart : !epIsStart;
  }
  return 'ok';
}
