import type { PlanoRamal, IPlanoEngineCore } from './PlanoState.ts';
import {
  _firstSegmentAngle,
  checkRamalAngles,
  segmentIntersectionPoint,
  snapTributaryToPadre45Deg,
} from './drawingAngles.ts';
import { _statusMsg, calculateRamalLength } from './ramalMeasure.ts';
import { finishRamal, checkCrossRamalAngle } from './finishRamal';
import { detectarCanalEnExtremos, resolveCanalForPoint } from './channelAssociation';
import { canJoinTributario, puntoEnCaja } from './junctionAutoSplit.ts';
import { cancelRamal, finishArea, reverseRamalEndpoints } from './drawingUtils.ts';
import { commitOpenGuide } from './guideLines.ts';
import { isLdesvioRamalId } from '../../utils/crossFloorStorage.ts';
import { clasificarTeeDibujo, clasificarUnionesRci } from './intersectionTrim.ts';
import { cercaExtremoRci } from './rciEndJunction.ts';

/** Las herramientas del visor: sel (seleccionar), line (tubería), dim (cota), text, baj (bajante), mon (montante), pan, area, erase, segdel/delm (borrar segmento/montante), red_pub, cont (contador), calent, canal, caja, gab (gabinete) y guide (línea guía). */
export type ToolType =
  | 'sel'
  | 'line'
  | 'dim'
  | 'text'
  | 'baj'
  | 'mon'
  | 'pan'
  | 'area'
  | 'erase'
  | 'segdel'
  | 'delm'
  | 'red_pub'
  | 'cont'
  | 'calent'
  | 'canal'
  | 'caja'
  | 'gab'
  | 'guide'
  | 'muro';

function toolCursor(tool: string): string {
  return tool === 'pan' ? 'grab' : tool === 'sel' ? 'default' : 'crosshair';
}

/** Cambia la herramienta activa (si había una tubería o un área a medias, se cierran solos). */
export function setTool(engine: IPlanoEngineCore, t: ToolType): void {
  if (engine.activeRamal && engine.activeRamal.pts.length >= 2 && t !== 'line') finishRamal(engine);
  else if (engine.activeRamal && t !== 'line') cancelRamal(engine);
  if (engine.activeArea && t !== 'area') finishArea(engine);
  if (t !== 'dim') engine._dimStart = null;
  // Ítem 2: salir de la herramienta commitea la guía multisegmento (≥2 vértices) en vez de
  // descartarla; con 0-1 vértices commitOpenGuide la descarta. El MURO comparte el gesto de
  // guía (misma mecánica, esMuro nativo) — salir de él también commitea.
  if (t !== 'guide' && t !== 'muro') commitOpenGuide(engine);
  if (t !== 'canal') {
    engine._canalStart = null;
    engine._canalEje = null;
  }
  engine.tool = t;
  engine.canv.style.cursor = toolCursor(t);
  engine._emitStatus(_statusMsg(engine));
}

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

/** Etapa de ANCLAJE al bajante: si el cursor crudo está cerca de un bajante de la red, el extremo
 *  se ajusta a su posición; si el bajante no cae en la cuadrícula de ángulos, el segmento entero
 *  se desplaza en paralelo para no romper su dirección. El bajante es ancla fija.
 *  Ej: cursor a 12 px del BAN1 con snap → el nuevo vértice queda exacto en el centro. */
export function anclarABajante(
  engine: IPlanoEngineCore,
  pt: { x: number; y: number },
  last: number[],
  rawPt: { x: number; y: number },
): { pt: { x: number; y: number }; enBajante: boolean } {
  const ar = engine.activeRamal!;
  const lvlLabel = engine.nivelActual?.label ?? '';
  const bajThresh = 20 / engine.zoom;
  const nearBaj = engine.bajantes.find((b) => {
    if (engine._hiddenNets.has(b.net) || b.net !== ar.net) return false;
    const disp = b.desplazamientos?.[lvlLabel] || {};
    const bx = b.x + (disp.dx || 0);
    const by = b.y + (disp.dy || 0);
    return Math.hypot(rawPt.x - bx, rawPt.y - by) < bajThresh;
  });
  if (!nearBaj) return { pt, enBajante: false };
  const disp = nearBaj.desplazamientos?.[lvlLabel] || {};
  const bx = nearBaj.x + (disp.dx || 0);
  const by = nearBaj.y + (disp.dy || 0);
  // Bajante es el ancla: el ramal se adapta a su posición, el bajante nunca se mueve.
  if (!engine.snapMode) {
    // Sin snap: conectar directo al centro del bajante.
    return { pt: { x: bx, y: by }, enBajante: true };
  }
  const snappedPt = engine.snapAngle(last[0], last[1], bx, by, ar.net, ar.tipo);
  if (Math.hypot(snappedPt.x - bx, snappedPt.y - by) < 1) {
    // El bajante está sobre un ángulo válido → snap exacto al centro (conectado).
    return { pt: { x: bx, y: by }, enBajante: true };
  }
  // El bajante NO está sobre el snap grid: proyectar el extremo sobre un rayo FIJO desde
  // `last` casi nunca pasa justo por el centro, dejando el ramal cerca pero sin conectar
  // (el bug reportado). En vez de eso, el segmento entero se DESPLAZA en paralelo — se
  // mueve tanto el vértice anterior (`last`) como el nuevo extremo por el mismo delta
  // perpendicular — hasta quedar exactamente sobre el bajante. El ángulo/dirección del
  // segmento se preserva intacto, solo cambia su posición.
  const dx = snappedPt.x - last[0],
    dy = snappedPt.y - last[1];
  const dlen = Math.hypot(dx, dy) || 1;
  const ux = dx / dlen,
    uy = dy / dlen;
  // Normal unitaria al rayo (perpendicular a la dirección válida).
  const nx = -uy,
    ny = ux;
  const perp = (bx - last[0]) * nx + (by - last[1]) * ny;
  const lastIdx = ar.pts.length - 1;
  ar.pts[lastIdx] = [last[0] + perp * nx, last[1] + perp * ny];
  // Si el desplazamiento resultante rompe el ángulo del segmento ANTERIOR (cuando ya
  // había más de un punto), el chequeo de ángulos más abajo rechaza el trazo completo con
  // la alerta habitual — no se corrompe silenciosamente un ramal de varios tramos.
  return { pt: { x: bx, y: by }, enBajante: true };
}

/** Etapa de VALIDACIÓN de ángulos del segmento en curso: devuelve true si el trazo se rechaza
 *  (ya mostró la alerta). Un extremo conectado a ramal, bajante o caja no se valida contra la
 *  cuadrícula: su ángulo lo dicta la geometría existente.
 *  Ej: giro de 53° en red sanitaria → alerta «Ángulo no recomendado» y true. */
export function validarAngulosTrazo(
  engine: IPlanoEngineCore,
  pt: { x: number; y: number },
  snappedToSeg: boolean,
  enBajante: boolean,
): boolean {
  const ar = engine.activeRamal!;
  if (ar.pts.length < 2) return false;
  // Un segmento de CONEXIÓN (el extremo pega a un ramal existente o bajante) no se valida
  // contra la cuadrícula: su ángulo está dictado por la geometría del ramal existente, no
  // por un giro libre. Validar solo los giros ya dibujados del ramal en curso. El último
  // tramo comprometido que ATERRIZA en una caja tampoco se valida (orig. usuario: las
  // entradas a caja no llevan validación de ángulo).
  const committed = [...ar.pts];
  const lastCommitted = committed[committed.length - 1];
  const landingCaja = committed.length >= 2 && puntoEnCaja(engine, lastCommitted, ar.net);
  const testPts = landingCaja ? committed.slice(0, -1) : committed;
  // Cursor dentro de una caja (más allá del radio de snap al centro con zoom abierto):
  // el tramo en curso aterriza en ella igual que un extremo conectado — no validar.
  const connectedToExisting =
    snappedToSeg || enBajante || puntoEnCaja(engine, [pt.x, pt.y], ar.net);
  const finalPts = connectedToExisting ? testPts : [...testPts, [pt.x, pt.y]];
  const trazoNet = ar.net;
  if (finalPts.length >= 2 && !checkRamalAngles(finalPts, trazoNet, ar.tipo, engine.snapMode)) {
    engine.triggerAlert(
      'Ángulo no recomendado',
      trazoNet === 'san' || trazoNet === 'll'
        ? 'Las redes sanitarias y de lluvias solo permiten ángulos de 45°. Usar línea guía para ajustar ángulo.'
        : (trazoNet === 'af' || trazoNet === 'ac') && ar.tipo === 'tributario'
          ? 'Los tributarios de AF/AC solo permiten ángulos de 90°. Usar línea guía para ajustar ángulo.'
          : 'Esta red debe diseñarse con ángulos de 45° o 90°. Usar línea guía para ajustar ángulo.',
    );
    return true;
  }
  return false;
}

/** Cada clic agrega un tramo más a la tubería que estás dibujando, rechazando ángulos que la red
 *  no permita (tolerancia 0.5°). */
export function handleLineDown(engine: IPlanoEngineCore, px: number, py: number): void {
  let pt: { x: number; y: number } = { x: px, y: py };
  let conectandoTee = false;
  if (!engine.activeRamal) {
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
            return;
          }
          if (
            continueRamal.accesorioFin === 'teeLlaveTerminal' ||
            continueRamal.accesorioFin === 'llaveTerminal'
          ) {
            engine.triggerAlert(
              'Dirección de flujo inválida',
              'No se puede continuar así: la llave terminal quedaría con flujo saliendo hacia otro tramo.',
            );
            return;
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
      return;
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
          return;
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
  } else {
    // Cierre por proximidad: punta repetida o polígono completo.
    if (cerrarPorProximidad(engine, pt)) return;
    const last = engine.activeRamal.pts[engine.activeRamal.pts.length - 1];

    // Guardar la posición cruda del cursor ANTES del snap para el chequeo de proximidad al
    // bajante
    const rawPt = { x: pt.x, y: pt.y };

    let snappedToSeg = false;
    if (engine._ventFirstSegDir && engine.activeRamal.pts.length === 1) {
      // Primer segmento de un ramal de ventilación que empezó en un codo reventilado — se
      // bloquea a la orientación propia del ramal sanitario ahí, en vez de la cuadrícula
      // genérica de 45°. Solo aplica a este segmento; se consume de inmediato para que los
      // segmentos siguientes peguen normal.
      const dirv = engine._ventFirstSegDir;
      const relX = pt.x - last[0],
        relY = pt.y - last[1];
      const relLen = Math.hypot(relX, relY);
      if (relLen > 0.01) {
        const proj = relX * dirv.x + relY * dirv.y;
        const perpDist = Math.abs(relX * dirv.y - relY * dirv.x);
        if (perpDist / relLen > 0.15) {
          engine.triggerAlert(
            'Ángulo bloqueado',
            'El primer trazo de ventilación en un codo reventilado sigue la dirección del ramal sanitario — no puede cambiar de ángulo aquí.',
          );
        }
        // Conservar la distancia real del cursor (relLen) como largo del segmento, solo la
        // DIRECCIÓN se bloquea a dirv — proyectar solo a `proj` colapsaba el segmento a casi
        // cero cuando el cursor se movía casi perpendicular a dirv, creando un punto
        // degenerado de longitud cero.
        const sign = proj >= 0 ? 1 : -1;
        pt = { x: last[0] + dirv.x * relLen * sign, y: last[1] + dirv.y * relLen * sign };
      }
      engine._ventFirstSegDir = null;
    } else if (engine.snapMode) {
      pt = engine.snapAngle(
        last[0],
        last[1],
        pt.x,
        pt.y,
        engine.activeRamal.net,
        engine.activeRamal.tipo,
      );
    }

    const ar = engine.activeRamal;
    const activeRamales =
      ar!.tipo === 'tributario'
        ? engine.ramales.filter(
            (r) =>
              (r.net === ar!.net && !engine.padreTributario) ||
              r.id === engine.padreTributario ||
              (r.tipo === 'tributario' && r.net === ar!.net),
          )
        : engine.ramales.filter((r) => r.net === ar!.net);
    // Item 5: el trazo de ventilación pega en 45°/90° a los ramales sanitarios
    // (unión Y / codo reventilado) — mismos candidatos del snap 45° del
    // tributario. Sin esto, la conexión vent↔san aterrizaba en cualquier ángulo
    // (44°/46°) vía la proyección perpendicular de snapToExisting.
    const snapCandidates =
      ar!.net === 'vent'
        ? [...activeRamales, ...engine.ramales.filter((r) => r.net === 'san')]
        : activeRamales;
    let bestSnap: { x: number; y: number } | null = null;
    let bestSnapDist = Infinity;
    for (const r of snapCandidates) {
      if (r.id === ar!.id) continue;
      if (ar!.tipo === 'ramal' && r.tipo === 'tributario') continue;
      let sp = null;
      if (engine.snapMode && (r.id === engine.padreTributario || !engine.padreTributario)) {
        sp = snapTributaryToPadre45Deg(pt.x, pt.y, last[0], last[1], r.pts, 20 / engine.zoom);
      } else {
        sp = engine._snapToSegment(pt.x, pt.y, r.pts, 20 / engine.zoom);
      }
      if (sp) {
        const d = Math.hypot(sp.x - pt.x, sp.y - pt.y);
        if (d < bestSnapDist) {
          bestSnapDist = d;
          bestSnap = sp;
        }
      }
    }
    if (bestSnap) {
      pt = bestSnap;
      snappedToSeg = true;
    }

    if (!snappedToSeg) {
      // Trazo de canal en curso: extremo exento del tope → puede enganchar bajantes llenos.
      const ptArr: number[] = Array.isArray(pt) ? pt : [pt.x, pt.y];
      const esCanalActivo = !!detectarCanalEnExtremos(engine, [...(ar!.pts || []), ptArr]).canal;
      const sp = engine.snapToExisting(pt.x, pt.y, ar!.net, ar!.tipo, esCanalActivo);
      if (sp) {
        // La misma guardia que la rama de "empezar un tributario nuevo" arriba —
        // snapToExisting no tiene restricciones y felizmente pega a CUALQUIER vértice de ramal,
        // no solo al padre seleccionado. Sin esto, clicar cerca de un ramal distinto mientras se
        // continúa un tributario en curso se enganchaba en silencio al ramal equivocado (o caía
        // al chequeo de ángulo, que disparaba una alerta "Ángulo no recomendado" no relacionada
        // en vez de explicar el problema real).
        if (engine.tipoTramo === 'tributario') {
          const snappedRamal = engine.ramales.find(
            (r) =>
              r.net === ar!.net &&
              r.id !== ar!.id &&
              r.pts.some(([rx, ry]) => Math.hypot(rx - sp.x, ry - sp.y) < 0.5),
          );
          // Feature orig. #5: sin padre explícito, snap a cualquier ramal es válido.
          // Advertencia "Ramal padre incorrecto" inhabilitada — snap permitido.
          if (
            snappedRamal &&
            engine.padreTributario &&
            snappedRamal.id !== engine.padreTributario &&
            !canJoinTributario(engine, snappedRamal)
          ) {
            // no-op: la advertencia está inhabilitada.
          }
        }
        pt = sp;
      }
    }
    const anclado = anclarABajante(engine, pt, last, rawPt);
    pt = anclado.pt;
    if (validarAngulosTrazo(engine, pt, snappedToSeg, anclado.enBajante)) return;

    const propuesta = {
      ...engine.activeRamal,
      id: engine.activeRamal.id ?? '',
      piso: String(engine.nivelActual?.n ?? ''),
      pts: [...engine.activeRamal.pts, [pt.x, pt.y]],
    };
    // rci (Red Contra Incendio): la unión ambigua NO alerta aquí — se clasifica por punto y la
    // ÚNICA decisión se pide al TERMINAR el trazo (validarYUnirRamal), sin bloquear el clic.
    const esRci = propuesta.net === 'rci';
    const paresUnionRci = esRci
      ? clasificarUnionesRci(
          propuesta,
          engine.ramales,
          (p) => puntoEnCaja(engine, p, propuesta.net),
          Math.max(0.5, 20 / (engine.zoom || 1)),
        ).flatMap((u) =>
          u.candidatos.map((c) => ({ ids: [c.rama.id, c.tronco.id] as const, punto: u.punto })),
        )
      : [];
    const union = clasificarTeeDibujo(propuesta, engine.ramales, (p) =>
      puntoEnCaja(engine, p, propuesta.net),
    );
    if (union.ambigua && !esRci) {
      engine.triggerAlert(
        'Conexión en tee ambigua',
        'El punto toca más de dos trazos. Conecta a un solo ramal.',
      );
      return;
    }
    // Una tee confirmable no es un cruce. Los demás encuentros se validan normalmente.
    {
      const ppts = engine.activeRamal.pts;
      const lastIdx = ppts.length - 1;
      if (lastIdx >= 0) {
        const segStart = ppts[lastIdx];
        const segEnd = [pt.x, pt.y] as number[];
        for (const r of engine.ramales) {
          if (r.net !== engine.activeRamal.net) continue;
          if (r.piso && propuesta.piso && r.piso !== propuesta.piso) continue;
          if (r.id === engine.activeRamal.id) continue;
          if (!r.pts || r.pts.length < 2) continue;
          for (let si = 0; si < r.pts.length - 1; si++) {
            // Entrar a la misma caja no es cruzar: el cruce que cae dentro del cuadro de
            // una caja de la red (los trazos solo entran a ella, no se conectan entre sí)
            // no dispara la alerta.
            const hit = segmentIntersectionPoint(segStart, segEnd, r.pts[si], r.pts[si + 1]);
            const eximeRci =
              esRci &&
              !!hit &&
              paresUnionRci.some(
                (p) =>
                  (r.id === p.ids[0] || r.id === p.ids[1]) &&
                  Math.hypot(hit![0] - p.punto[0], hit![1] - p.punto[1]) < 0.5,
              );
            if (
              hit &&
              !eximeRci &&
              union.tee &&
              (r.id === union.tee.rama.id || r.id === union.tee.tronco.id) &&
              Math.hypot(hit[0] - union.tee.punto[0], hit[1] - union.tee.punto[1]) < 0.5
            )
              continue;
            if (hit && !puntoEnCaja(engine, hit, engine.activeRamal.net)) {
              // rci (Red Contra Incendio): un cruce a menos de TOL_EXTREMO_RCI de una PUNTA del
              // ramal golpeado NO es un cruce: el usuario está llegando/arrancando en la punta.
              // El ajuste de cierre (ajustarExtremosRci) la apoya EXACTA y la unión sale como
              // codo; sin esto saltaba «Cruce de líneas no permitido» a 2-5 px de la punta.
              if (esRci && cercaExtremoRci(hit, r)) continue;
              // Un tributario que cruza cualquier ramal distinto a su padre es la violación de
              // padre, no un cruce genérico — este chequeo geométrico corrió ANTES de que el
              // chequeo de padre por snap-de-vértice de arriba tuviera oportunidad (ese solo
              // dispara con coincidencia exacta de vértice; un mero cruce a través del cuerpo del
              // ramal equivocado no termina exactamente en un vértice, así que caía aquí primero
              // con un mensaje que no explicaba el problema real).
              if (engine.tipoTramo === 'tributario') {
                // Feature orig. #5: sin padre seleccionado, un tributario puede cruzar
                // cualquier ramal (ese será su padre autodetectado). Con padre explícito,
                // CRUZAR (pasar de largo, no llegar) un ramal que no es el padre —ni un
                // tributario— dispara el cruce (orig. usuario). Llegar AL padre no cruza:
                // segmentsIntersect descarta el extremo de llegada.
                if (
                  engine.padreTributario &&
                  r.id !== engine.padreTributario &&
                  r.tipo !== 'tributario'
                ) {
                  engine.triggerAlert(
                    'Cruce de líneas no permitido',
                    'El trazo cruza otro trazo de la misma red. No se permite el cruce de líneas en la misma cota de dibujo.',
                  );
                  return;
                }
              } else {
                engine.triggerAlert(
                  'Cruce de líneas no permitido',
                  'El trazo cruza otro trazo de la misma red. No se permite el cruce de líneas en la misma cota de dibujo.',
                );
                return;
              }
            }
          }
        }
      }
    }
    conectandoTee = !!union.tee;
    engine.activeRamal.pts.push([pt.x, pt.y]);
    engine.activeRamal.totalL = calculateRamalLength(engine.activeRamal.pts, engine);

    // Chequeo de tee entre ramales: validar el ángulo entre el ramal activo y cualquier ramal
    // existente. Ramal de canal (orig. usuario): sale del canal a cualquier ángulo y aterriza
    // donde sea — sin validación de ángulo de cruce/llegada.
    {
      const ppts = engine.activeRamal.pts;
      const lastIdx = ppts.length - 1;
      const esCanalActivo = !!detectarCanalEnExtremos(engine, ppts).canal;
      if (
        !esCanalActivo &&
        lastIdx >= 1 &&
        !checkCrossRamalAngle(engine, ppts[lastIdx - 1], ppts[lastIdx], engine.activeRamal.id || '')
      ) {
        engine.activeRamal.pts.pop();
        engine.activeRamal.totalL = calculateRamalLength(engine.activeRamal.pts, engine);
        engine._markDirty();
        engine.render();
        return;
      }
      // Primer segmento: el punto de conexión es pts[0], así que se pasa pts[1] como pA y pts[0]
      // como pB
      if (
        !esCanalActivo &&
        lastIdx >= 2 &&
        !checkCrossRamalAngle(engine, ppts[1], ppts[0], engine.activeRamal.id || '')
      ) {
        engine.activeRamal.pts.pop();
        engine.activeRamal.totalL = calculateRamalLength(engine.activeRamal.pts, engine);
        engine._markDirty();
        engine.render();
        return;
      }
    }
  }
  const estado = _statusMsg(engine);
  engine._emitStatus(conectandoTee ? `Conexión en tee · ${estado}` : estado);
  engine.render();
}

export { handleDimDown, handleTextDown, handleAreaDown, dimSnapEnd } from './annotationTools.ts';
export { handleDrawingMouseMove, handleDoubleClick } from './drawingMouseHandlers.ts';
