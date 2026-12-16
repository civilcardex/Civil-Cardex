/** Inicio de línea: continuar un ramal existente o empezar uno nuevo desde un clic, y cierre por proximidad.
 *  Ej: clic en el extremo de RAF1 → sigue RAF1; clic en espacio libre → trazo nuevo en ese punto. */

import type { PlanoRamal, IPlanoEngineCore } from './PlanoState.ts';
import { calculateRamalLength } from './ramalMeasure.ts';
import { finishRamal } from './finishRamal';
import { reverseRamalEndpoints } from './drawingUtils.ts';
import { resolveCanalForPoint } from './channelAssociation';
import { canJoinTributario } from './junctionAutoSplit.ts';
import { isLdesvioRamalId } from '../../utils/crossFloorStorage.ts';

/** Etapa de CIERRE del trazo en curso: si el clic vuelve a la última punta, o al inicio con
 *  ≥3 puntos (cierra el polígono), finaliza el ramal. Devuelve true si ya cerró.
 *  Ej: dibujando 3 lados y clic en pts[0] → se agrega el vértice y se cierra. */
export function cerrarPorProximidad(
  engine: IPlanoEngineCore,
  pt: { x: number; y: number },
): boolean {
  const ar = engine.activeRamal!;
  const last = ar.pts[ar.pts.length - 1];
  const first = ar.pts[0];
  const SNAP_CLOSE = 6 / engine.zoom;
  if (Math.hypot(pt.x - last[0], pt.y - last[1]) < SNAP_CLOSE) {
    finishRamal(engine);
    return true;
  }
  if (ar.pts.length >= 3 && Math.hypot(pt.x - first[0], pt.y - first[1]) < SNAP_CLOSE) {
    ar.pts.push([first[0], first[1]]);
    ar.totalL = calculateRamalLength(ar.pts, engine);
    finishRamal(engine);
    return true;
  }
  return false;
}

/** Etapa de inicio del clic: busca continuación en un extremo y, si no, crea el ramal nuevo anclado.
 *  Devuelve true si handleLineDown debe salir ya (continuó o rechazó).
 *  Ej: clic sobre el cuerpo de un ramal -> true con aviso de estado. */
export function iniciarTrazoDeLinea(engine: IPlanoEngineCore, px: number, py: number): boolean {
  let pt: { x: number; y: number } = { x: px, y: py };
  // Feature orig. #5: el padre de un tributario se autodetecta al conectar el trazo — ya no
  // se exige seleccionar padre manualmente.
  // Buscar un ramal existente para CONTINUAR antes de hacer cualquier snap genérico — esto
  // debe ganarle a snapToExisting eligiendo un objetivo cercano-pero-distinto (p.ej. un
  // bajante desplazado lejos de este mismo extremo); si no, clicar de vuelta sobre un extremo
  // que lleva un accesorio empieza en silencio un ramal nuevo no relacionado en vez de
  // continuar el existente.
  // EN rci NO se continúa (ped. usuario): todo trazo nace como RAMAL NUEVO (el que conecta
  // ramales paralelos es un tramo propio del extractor, no una extensión del primero).
  const buscaContinuacion = engine.activeNet !== 'rci';
  let activeNetsRamales = buscaContinuacion
    ? engine.ramales.filter(
        (rm) =>
          rm.net === engine.activeNet &&
          !(engine.tipoTramo === 'ramal' && rm.tipo === 'tributario'),
      )
    : [];
  if (engine.tipoTramo === 'tributario') {
    // Continuar un tributario existente (desde su propio extremo) debe seguir siendo posible,
    // no solo continuar el padre mismo — restringir solo a `id === padreTributario` hacía que
    // clicar cerca del extremo de un tributario existente cayera en "empezar un ramal nuevo"
    // en vez de extenderlo.
    activeNetsRamales = activeNetsRamales.filter(
      (rm) =>
        rm.id === engine.padreTributario ||
        (rm.tipo === 'tributario' && rm.padre === engine.padreTributario),
    );
  }
  let continueRamal: PlanoRamal | null = null;
  let reversePoints = false;
  const CONTINUE_THRESH = 30 / engine.zoom;
  // Fallback para prolongación san: si no se encontró candidato con filtro padre,
  // buscar cualquier tributario del mismo net (permite extender desde extremo libre
  // aunque el padre no esté seleccionado exactamente).
  // ini/fin están sobrecargados: autoDetectRamalConnections (PlanoEngineNetwork.ts) escribe
  // ahí el código de un bajante cuando el extremo descarga en uno, pero TAMBIÉN escribe el
  // label/id de un ramal vecino cuando solo toca otro ramal (sin bajante) — y ese segundo caso
  // corre automáticamente en cada _markDirty(), o sea justo después de terminar cualquier
  // ramal. Solo el caso del bajante debe bloquear la continuación; un extremo que solo toca
  // otro ramal debe seguir siendo continuable.
  const isBajanteCode = (v: string) => engine.bajantes.some((b) => (b.code || b.id) === v);
  // Clic sobre el extremo del LD_ (ramal desvio entrepisos) que toca SU bajante/montante
  // (hay fantasma entrepisos): NO se continúa el LD — nace un ramal NUEVO con etiqueta
  // propia que toma la carga del bajante vía la asociación de salida (ini + alimentaIds).
  // El extremo del anillo (lejos del bajante) sí sigue continuable.
  const ldContinuable = (rm: PlanoRamal, ep: number[]): boolean => {
    if (!isLdesvioRamalId(rm.id)) return true;
    const host = engine.bajantes.find((b) => b.id === rm.id.slice(3));
    if (!host) return true;
    return Math.hypot(host.x - ep[0], host.y - ep[1]) > CONTINUE_THRESH;
  };
  for (const rm of activeNetsRamales) {
    const firstPt = rm.pts[0];
    const lastPt = rm.pts[rm.pts.length - 1];
    const dFirst = Math.hypot(px - firstPt[0], py - firstPt[1]);
    const dLast = Math.hypot(px - lastPt[0], py - lastPt[1]);
    // Un extremo que ya descarga en un bajante (rm.ini/fin tiene el código del bajante) NO
    // debe tratarse como objetivo de "continuar este ramal" — eso dejaba pasar un clic ahí
    // por el bloque de no-empezar-sobre-bajante de abajo (continueRamal gana primero), igual
    // que clicar el círculo del propio bajante quedaría bloqueado. En su lugar cae al
    // chequeo de bajante más abajo, que lo atrapa y alerta.
    // Para san/ll/vent ramales principales (pts-driven, donde _tribReversed NO compensa
    // el flip del renderer), NO se continúa desde el INICIO (dFirst) vía reversión — eso
    // voltearía la dirección de flujo. Se deja caer al bloque de merge de finishRamal que
    // preserva el target revirtiendo el trazo nuevo. Para af/ac/gas/trib sí se permite
    // (ahí _tribReversed compensa la reversión).
    const isPtsDrivenMain = rm.tipo !== 'tributario' && ['san', 'll', 'vent'].includes(rm.net);
    if (dFirst < CONTINUE_THRESH && dFirst <= dLast && !isPtsDrivenMain) {
      if (rm.ini && isBajanteCode(rm.ini)) continue;
      if (!ldContinuable(rm, firstPt)) continue;
      continueRamal = rm;
      reversePoints = true;
      break;
    } else if (dLast < CONTINUE_THRESH) {
      if (rm.fin && isBajanteCode(rm.fin)) continue;
      if (!ldContinuable(rm, lastPt)) continue;
      continueRamal = rm;
      break;
    }
  }
  if (!continueRamal && engine.tipoTramo === 'tributario') {
    for (const rm of engine.ramales) {
      if (rm.net !== engine.activeNet || rm.tipo !== 'tributario') continue;
      const firstPt = rm.pts[0];
      const lastPt = rm.pts[rm.pts.length - 1];
      const dFirst = Math.hypot(px - firstPt[0], py - firstPt[1]);
      const dLast = Math.hypot(px - lastPt[0], py - lastPt[1]);
      if (dFirst < CONTINUE_THRESH && dFirst <= dLast) {
        if (rm.ini && isBajanteCode(rm.ini)) continue;
        if (!ldContinuable(rm, firstPt)) continue;
        continueRamal = rm;
        reversePoints = true;
        break;
      } else if (dLast < CONTINUE_THRESH) {
        if (rm.fin && isBajanteCode(rm.fin)) continue;
        if (!ldContinuable(rm, lastPt)) continue;
        continueRamal = rm;
        break;
      }
    }
  }

  if (continueRamal) {
    if (reversePoints) {
      if (continueRamal.tipo === 'tributario') {
        // Tributario: invertir solo el orden de pts para que la herramienta extienda desde el
        // lado clicado. La bandera _tribReversed deja que el renderer corrija la flecha de
        // dirección de flujo.
        continueRamal.pts = continueRamal.pts.toReversed();
        continueRamal._tribReversed = !continueRamal._tribReversed;
      } else {
        if (continueRamal.accesorioInicio === 'sifon') {
          engine.triggerAlert(
            'Dirección de flujo inválida',
            'No se puede continuar así: el sifón quedaría recibiendo flujo entrante.',
          );
          return true;
        }
        if (
          continueRamal.accesorioFin === 'teeLlaveTerminal' ||
          continueRamal.accesorioFin === 'llaveTerminal'
        ) {
          engine.triggerAlert(
            'Dirección de flujo inválida',
            'No se puede continuar así: la llave terminal quedaría con flujo saliendo hacia otro tramo.',
          );
          return true;
        }
        reverseRamalEndpoints(continueRamal);
      }
    }

    // Si el punto desde el que continuamos lleva un accesorio de extremo, convertirlo a un
    // accesorio fijo de mitad de ramal (accMed) antes de que deje de ser el último punto.
    if (continueRamal.accesorioFin) {
      const oldLastIdx = continueRamal.pts.length - 1;
      continueRamal.accMed = {
        ...(continueRamal.accMed || {}),
        [`accMed${oldLastIdx}`]: continueRamal.accesorioFin,
      };
      continueRamal.accesorioFin = '';
      continueRamal.diametroFin = '';
    }

    engine.activeRamal = {
      id: continueRamal.id,
      net: continueRamal.net,
      tipo: continueRamal.tipo,
      padre: continueRamal.padre,
      pts: [...continueRamal.pts],
      totalL: continueRamal.totalL,
    };
    engine._emitStatus(`Continuando ramal: ${continueRamal.id}`);
    engine.render();
    return true;
  }

  // Iniciar un trazo SOBRE un bajante está PERMITIDO (pedido explícito del usuario): el
  // snapToExisting de abajo ancla el clic al centro del bajante y finishRamal asocia el
  // inicio vía alimentaIds + r.ini — igual que la llegada con recibeDeIds + r.fin.
  // Si el inicio cae dentro de un canal, el trazo será ramal de canal (exento del tope de
  // asociaciones) → se permiten bajantes llenos en el snap.
  const inicioEnCanal = !!resolveCanalForPoint(engine, pt.x, pt.y);
  const sp = engine.snapToExisting(pt.x, pt.y, engine.activeNet, engine.tipoTramo, inicioEnCanal);
  if (sp) {
    // snapToExisting felizmente pega a CUALQUIER vértice de ramal cercano, sin importar qué
    // ramal se eligió como padre del tributario — así un clic cerca de un ramal distinto al
    // padre seleccionado creaba en silencio el tributario contra el equivocado. Bloquearlo.
    if (engine.tipoTramo === 'tributario') {
      const snappedRamal = engine.ramales.find(
        (r) =>
          r.net === engine.activeNet &&
          r.pts.some(([rx, ry]) => Math.hypot(rx - sp.x, ry - sp.y) < 0.5),
      );
      // Feature orig. #5: sin padre seleccionado, el snap a cualquier ramal es válido (el
      // padre se autodetecta). Con padre explícito, solo se permite ese padre (o trib-trib).
      if (
        snappedRamal &&
        engine.padreTributario &&
        snappedRamal.id !== engine.padreTributario &&
        !canJoinTributario(engine, snappedRamal)
      ) {
        // Advertencia "Ramal padre incorrecto" inhabilitada — snap permitido.
      }
      pt = sp;
    }
    // Un ramal de ventilación que empieza exactamente sobre un punto de sanitaria (unión de
    // codo reventilado) debe tener su PRIMER segmento siguiendo la dirección local de la
    // tubería sanitaria ahí — no un ángulo arbitrario de la cuadrícula de 45°. Se busca qué
    // segmento san es dueño de este vértice y se recuerda su orientación; se consume (y
    // limpia) en cuanto se coloca el primer segmento, abajo.
    engine._ventFirstSegDir = null;
    if (engine.activeNet === 'vent') {
      for (const sr of engine.ramales) {
        if (sr.net !== 'san' || !sr.pts?.length) continue;
        const idx = sr.pts.findIndex(([sx, sy]) => Math.hypot(sx - sp.x, sy - sp.y) < 0.5);
        if (idx === -1) continue;
        const a = idx > 0 ? sr.pts[idx - 1] : sr.pts[idx + 1];
        const b = sr.pts[idx];
        if (a && b) {
          const ddx = b[0] - a[0],
            ddy = b[1] - a[1];
          const len = Math.hypot(ddx, ddy);
          if (len > 0.01) engine._ventFirstSegDir = { x: ddx / len, y: ddy / len };
        }
        break;
      }
    }
    pt = sp;
  } else {
    let activeNetsRamales = engine.ramales.filter((r) => r.net === engine.activeNet);
    if (engine.tipoTramo === 'tributario') {
      activeNetsRamales = activeNetsRamales.filter((r) => r.id !== engine.padreTributario);
    }
    let onSegmentRamal: PlanoRamal | null = null;
    let segSnapPt: { x: number; y: number } | null = null;
    const SNAP_THRESH = 12 / engine.zoom;

    let bestSegDist = Infinity;
    for (const r of activeNetsRamales) {
      const segSnap = engine._snapToSegment(pt.x, pt.y, r.pts, SNAP_THRESH);
      if (segSnap) {
        const d = Math.hypot(segSnap.x - pt.x, segSnap.y - pt.y);
        if (d < bestSegDist) {
          bestSegDist = d;
          onSegmentRamal = r;
          segSnapPt = segSnap;
        }
      }
    }

    if (onSegmentRamal) {
      // El mismo clic que dispararía la guardia de padre por vértice arriba, solo que cae
      // sobre el CUERPO del ramal en vez de un vértice — debe mostrar el mismo modal, no el
      // texto genérico no relacionado de "no puedes iniciar sobre un segmento" (que para un
      // tributario confunde: el problema real es sobre QUÉ ramal cae, no que caiga sobre un
      // segmento).
      if (engine.tipoTramo === 'tributario') {
        if (canJoinTributario(engine, onSegmentRamal)) {
          if (segSnapPt) pt = segSnapPt;
        } else {
          // Advertencia "Ramal padre incorrecto" inhabilitada — conexión sobre cuerpo permitida.
          if (segSnapPt) pt = segSnapPt;
        }
      } else {
        engine._emitStatus(
          'No puedes iniciar un ramal sobre un segmento. Inicia en espacio libre o en un vértice.',
        );
        return true;
      }
    }
  }
  engine.activeRamal = {
    net: engine.activeNet,
    tipo: engine.tipoTramo,
    padre: engine.tipoTramo === 'tributario' ? engine.padreTributario : null,
    pts: [[pt.x, pt.y]],
    totalL: 0,
  };
  return false;
}
