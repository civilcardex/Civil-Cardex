import type { IPlanoEngineCore, PlanoRamal } from './PlanoState.ts';
import { REDES_PRESION, validarTrazoPresion } from './nodos';
import { junctionHasIncomingFlow, junctionHasOutgoingFlow } from '../../utils/flowDirection.ts';
import { flipRamalFlow, ramalFlowDirectionCheck } from './drawingFlow.ts';
import { calculateRamalLength } from './ramalMeasure.ts';
import {
  autoSplitJunctionAndSumFlow,
  checkRamalAnglesExcludingConnections,
  puntoEnCaja,
} from './junctionAutoSplit.ts';
import {
  anclaTeeEnTronco,
  clasificarTeeDibujo,
  clasificarUnionesRci,
  recortarEnPrimerCruce,
} from './intersectionTrim.ts';
import { ajustarExtremosRci, deshacerAjustesRci } from './rciEndJunction.ts';

/** Valida y aplica el recorte y la unión en el orden del editor. Un rechazo retira el ramal provisional. */
export function validarYUnirRamal(
  engine: IPlanoEngineCore,
  r: PlanoRamal,
  _isTrib: boolean,
  canalOrigenId: string | null,
): boolean {
  // Validación de dirección de flujo (san/vent/ll): todo ramal que se conecta a otro debe llevar
  // la dirección de flujo del ramal principal — p.ej. si el ramal principal fluye a la derecha,
  // el ramal que se conecta también debe fluir a la derecha (dot(flujoEntrante, flujoPrincipal) >
  // 0). Si el usuario lo dibujó contra la dirección del principal, se bloquea la creación con
  // una alerta en vez de crear en silencio una unión contraflujo. Solo aplica a uniones del
  // mismo grupo de red (san↔vent comparten la subred). El chequeo usa el helper compartido con
  // vectores LOCALES por extremo/ramal tocado (ítem 2, antes usaba el vector global del ramal,
  // que se equivocaba en ramales doblados) e incluye la regla del codo reventilado vent↔san
  // (ítem 5: el vent debe fluir alejándose de la unión).
  const pointOnSegment = (p: number[], a: number[], b: number[], tol: number): boolean => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 0.0001) return Math.hypot(p[0] - a[0], p[1] - a[1]) < tol;
    const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq;
    if (t < 0.02 || t > 0.98) return false;
    const px = a[0] + t * dx;
    const py = a[1] + t * dy;
    return Math.hypot(p[0] - px, p[1] - py) < tol;
  };
  if (r.net === 'san' || r.net === 'll' || r.net === 'vent') {
    const TOL = 0.5;
    // Item 10: un tributario san/ll/vent se crea apuntando hacia la unión — si el extremo que
    // toca otro ramal quedó en pts[0], se voltea para que la flecha quede mirando a la unión.
    const touchesRamal = (ep: number[]): boolean => {
      for (const other of engine.ramales) {
        if (other.id === r.id || !other.pts || other.pts.length < 2) continue;
        const sameGroup =
          other.net === r.net ||
          ((other.net === 'san' || other.net === 'vent') && (r.net === 'san' || r.net === 'vent'));
        if (!sameGroup) continue;
        const oEps = [other.pts[0], other.pts[other.pts.length - 1]];
        if (oEps.some((p) => Math.hypot(p[0] - ep[0], p[1] - ep[1]) < TOL)) return true;
        for (let i = 0; i < other.pts.length - 1; i++) {
          if (pointOnSegment(ep, other.pts[i], other.pts[i + 1], TOL)) return true;
        }
      }
      return false;
    };
    // ¿El punto cae sobre el CUERPO (interior de un segmento, no extremo) de otro ramal?
    const onBody = (p: number[]): boolean => {
      for (const other of engine.ramales) {
        if (!other.pts || other.pts.length < 2 || other.id === r.id) continue;
        if (other.net !== r.net) continue;
        for (let i = 0; i < other.pts.length - 1; i++) {
          const [ax, ay] = other.pts[i];
          const [bx, by] = other.pts[i + 1];
          const dx = bx - ax,
            dy = by - ay;
          const lenSq = dx * dx + dy * dy;
          if (lenSq < 0.0001) continue;
          const t = ((p[0] - ax) * dx + (p[1] - ay) * dy) / lenSq;
          if (t < 0.03 || t > 0.97) continue;
          const px = ax + t * dx,
            py = ay + t * dy;
          if (Math.hypot(p[0] - px, p[1] - py) < 0.6) return true;
        }
      }
      return false;
    };
    // ¿El punto toca un ramal SAN (vértice o cuerpo)? Para auto-orientar el vent recién
    // dibujado hacia afuera de la unión reventilado.
    const touchesSan = (ep: number[]): boolean => {
      for (const other of engine.ramales) {
        if (other.net !== 'san' || !other.pts || other.pts.length < 2) continue;
        if (other.pts.some((p) => Math.hypot(p[0] - ep[0], p[1] - ep[1]) < TOL)) return true;
        for (let i = 0; i < other.pts.length - 1; i++) {
          if (pointOnSegment(ep, other.pts[i], other.pts[i + 1], TOL)) return true;
        }
      }
      return false;
    };
    if (r.tipo === 'tributario' || r.pts.length >= 2) {
      const t0 = touchesRamal(r.pts[0]);
      const t1 = touchesRamal(r.pts[r.pts.length - 1]);
      // Un ramal/tributario que ATERRIZA en el CUERPO de otro ramal (split por cuerpo):
      // san/ll/vent debe fluir HACIA la unión (free→body), af/ac/gas DESDE la unión.
      // Para san, si el inicio toca cuerpo y el fin es libre, invertir para que fluya hacia el cuerpo.
      if (r.net === 'san' || r.net === 'll' || r.net === 'vent') {
        if (r.tipo !== 'tributario' && t0 && !t1 && onBody(r.pts[0])) {
          flipRamalFlow(r);
        }
      } else if (t1 && !t0 && onBody(r.pts[r.pts.length - 1])) {
        flipRamalFlow(r);
      }
      // Tributario SIN auto-voltteo (orig. usuario): se valida igual que un ramal — dibujado
      // en contraria (unión→aparato) dispara "Dirección de flujo incorrecta" y NO se crea.
      // Solo el dibujo aparato→unión (flujo hacia la conexión) pasa.
      // Vent recién dibujado: debe fluir ALEJÁNDOSE del punto sanitario (reventilado). Si el
      // usuario lo dibujó de afuera hacia el san (termina en san, empieza libre), se invierte
      // solo — igual que san/ll se auto-orienta hacia la unión. Sin esto, el trazo conectado
      // disparaba "Dirección de flujo incorrecta" obligando a redibujar. Nunca toca un vent
      // que termina en su propio bajante (stack): ahí terminar es lo correcto.
      if (r.net === 'vent' && r.pts.length >= 2) {
        const pStart = r.pts[0];
        const pEnd = r.pts[r.pts.length - 1];
        const endOnVentBajante = engine.bajantes.some(
          (b) => b.net === 'vent' && Math.hypot(b.x - pEnd[0], b.y - pEnd[1]) < TOL,
        );
        const endOnSanBajante = engine.bajantes.some(
          (b) => b.net === 'san' && Math.hypot(b.x - pEnd[0], b.y - pEnd[1]) < TOL,
        );
        if (!endOnVentBajante && (touchesSan(pEnd) || endOnSanBajante) && !touchesRamal(pStart)) {
          flipRamalFlow(r);
        }
      }
    }
    // Ítem 2/5: chequeo pre-push con el helper compartido (r aún no está en engine.ramales, se
    // pasa como extra). Aborto limpio: sin push, activeRamal = null + alerta.
    // Solo tributarios se auto-orientan al aterrizar en cuerpo — ramales deben validar flujo
    // Tributarios también validan (orig. usuario: T1T3 se creó en contra y pasó): su DESTINO
    // de flujo debe caer en la unión — drenar desde el tronco al aparato = alerta.
    const flowErr = ramalFlowDirectionCheck(engine, r, [r], TOL);
    if (flowErr) {
      engine.triggerAlert('Dirección de flujo incorrecta', flowErr);
      engine.activeRamal = null;
      engine._markDirty();
      engine.render();
      return false;
    }
  } else if (REDES_PRESION.has(r.net) && r.net !== 'rci') {
    // rci (Red Contra Incendio) NO valida sentido aquí: un tramo rci puede ser entrada y salida
    // a la vez según el nudo (el conector entre dos ramales "recibe" por ambos extremos) — la
    // dirección real la ordena el extractor RCI por conexiones, no por flechas de dibujo.
    const TOL = 0.5;
    // r todavía no está en engine.ramales, así que se incluye explícitamente junto al array vivo.
    const candidates = [r, ...engine.ramales];
    for (const ep of [r.pts[0], r.pts[r.pts.length - 1]]) {
      if (!junctionHasOutgoingFlow(candidates, r.net, ep, TOL)) {
        engine.triggerAlert(
          'Conexión sin salida',
          'Toda conexión en esta red debe tener al menos un ramal con dirección de flujo saliendo de ella.',
        );
        engine.activeRamal = null;
        engine._markDirty();
        engine.render();
        return false;
      }
    }
    // 'Conexión sin entrada' RETIRADA del dibujo (orig. usuario: aparatos con flechas hacia
    // sus extremos = ninguna pieza ENTRA a la T, y el dibujo se rechazaba entero). Queda
    // 'Conexión sin salida' (unión sin NINGUNA salida = inválida de verdad).
    for (const ep of [r.pts[0], r.pts[r.pts.length - 1]]) {
      if (!junctionHasIncomingFlow(candidates, r.net, ep, TOL)) {
        engine._emitStatus(
          'T sin ramal entrante — revisa las direcciones de flujo de los aparatos.',
        );
      }
    }
  }

  /* Distancia de ramales a muros: ya NO bloquea al terminar el trazo (ped. usuario 2026-12-03).
     Todos los chequeos de muro y separación de RCI se hacen juntos al pulsar «Cerrar dibujo»
     (closeValidation.revisarRciCierre) y lo que no cumpla sale en el resumen de cierre. */

  // AJUSTE DE PUNTAS rci (Red Contra Incendio) ANTES de clasificar las uniones: la punta del
  // trazo a < TOL de una punta ajena se apoya EXACTA en ella (codo 90°), y una punta ajena que
  // roza el cuerpo se apoya sobre el trazo, que gana el vértice (tee en el vértice). Sin esto el
  // clic cerca de la punta se pegaba al cuerpo 2-3 px antes y la unión salía como tee con muñón.
  // Si una validación posterior rechaza el trazo, los movimientos se DESHACEN abajo.
  const ajustesPuntasRci = r.net === 'rci' ? ajustarExtremosRci(engine, r) : [];

  // Clasificación de la(s) unión(es) ANTES de avisar o recortar. En rci (Red Contra Incendio)
  // se agrupan los extremos coincidentes por punto y CADA unión se evalúa una sola vez al
  // terminar el trazo: las claras se forman solas y las ambiguas piden UNA decisión (diálogo),
  // sin bloquear el trazo ni encadenar alertas. Las demás redes conservan su alerta.
  const esRci = r.net === 'rci';
  const dentroDeCajaR = (p: number[]) => puntoEnCaja(engine, p, r.net);
  let unionesRci: ReturnType<typeof clasificarUnionesRci> | null = null;
  let tee: ReturnType<typeof clasificarTeeDibujo>['tee'] = null;
  if (esRci) {
    unionesRci = clasificarUnionesRci(r, engine.ramales, dentroDeCajaR);
  } else {
    const clasificacionTee = clasificarTeeDibujo(r, engine.ramales, dentroDeCajaR);
    if (clasificacionTee.ambigua) {
      engine.triggerAlert(
        'Conexión en tee ambigua',
        'El punto toca más de dos trazos. Conecta a un solo ramal.',
      );
      engine.activeRamal = null;
      engine.render();
      return false;
    }
    tee = clasificacionTee.tee;
  }
  engine.ramales.push(r);
  // RECORTE EN EL PRIMER CRUCE (orig. usuario: "recortar siempre el excedente en la
  // intersección, no rechazar"): si el trazo se pasó del punto de unión, se corta JUSTO en el
  // cruce y la unión en T/Y se forma ahí (autoSplitJunctionAndSumFlow hace el resto). Antes el
  // sobrante hacía rechazar el trazo entero ("un tributario no puede cruzar un ramal") o dejaba
  // el cruce sin dividir. Aplica a ramales y tributarios, vengan de dibujo manual o de guía.
  {
    const recorte = recortarEnPrimerCruce(r.pts, engine.ramales, r.net, {
      ignorarIds: [r.id],
      piso: r.piso,
      dentroDeCaja: dentroDeCajaR,
    });
    if (recorte.invalido) {
      deshacerAjustesRci(engine, r, ajustesPuntasRci);
      engine.triggerAlert(
        'Conexión no permitida',
        'El trazo se cruza con otro ramal demasiado cerca de su inicio: conéctalo en un extremo o a mitad del trazo, sin atravesarlo.',
      );
      engine.ramales.pop();
      engine.activeRamal = null;
      engine._markDirty();
      engine.render();
      return false;
    }
    if (recorte.cortado) {
      r.pts = recorte.pts;
      r.totalL = +calculateRamalLength(r.pts, engine).toFixed(3);
      if (esRci) unionesRci = clasificarUnionesRci(r, engine.ramales, dentroDeCajaR);
      else tee = clasificarTeeDibujo(r, engine.ramales, dentroDeCajaR).tee;
    }
  }
  // Redes de presión (af/ac/gas/rci): las 3 verificaciones vivas BLOQUEAN el dibujo —
  // si el tramo viola (sale de aparato / entra a fuente / ciclo no declarado), se alerta
  // y NO queda dibujado (patrón pop de los checks de ángulo/cruce de abajo).
  const motivoPresion = validarTrazoPresion(r);
  if (motivoPresion) {
    deshacerAjustesRci(engine, r, ajustesPuntasRci);
    engine.triggerAlert('Trazo no válido', motivoPresion);
    engine.ramales.pop();
    engine.activeRamal = null;
    engine._markDirty();
    engine.render();
    return false;
  }
  // Bug #7: el segmento de CONEXIÓN (extremo que pega a otro ramal existente o a un bajante)
  // tiene el ángulo dictado por la geometría del ramal existente, no por la cuadrícula — no se
  // valida. Validar solo los segmentos libres (los que no tocan nada).
  // Ramal de canal (orig. usuario): sale del canal desde cualquier punto/ángulo — sin
  // validación de ángulo.
  if (!canalOrigenId && !checkRamalAnglesExcludingConnections(engine, r)) {
    deshacerAjustesRci(engine, r, ajustesPuntasRci);
    engine.triggerAlert(
      'Ángulo no recomendado',
      r.net === 'san' || r.net === 'll'
        ? 'Las redes sanitarias y de lluvias solo permiten ángulos de 0° y 45°. Usar línea guía para ajustar ángulo.'
        : (r.net === 'af' || r.net === 'ac') && r.tipo === 'tributario'
          ? 'Los tributarios de AF/AC solo permiten ángulos de 90°. Usar línea guía para ajustar ángulo.'
          : 'Esta red debe diseñarse con ángulos de 45° o 90°. Usar línea guía para ajustar ángulo.',
    );
    engine.ramales.pop();
    engine.activeRamal = null;
    engine._markDirty();
    engine.render();
    return false;
  }
  // Regla "Los ramales no se conectan a tributarios": autoSplitJunctionAndSumFlow devuelve si la
  // conexión fue bloqueada — aquí se hace cumplir retirando el ramal recién terminado (antes la
  // alerta salía y el ramal quedaba dibujado igualmente).
  if (esRci) {
    // rci: TODAS las uniones claras se aplican aquí, una sola vez cada una (el conector entre
    // dos ramales parte AMBOS cuerpos si aterriza a mitad de ambos). Sin re-enraizado: el
    // extractor RCI ordena el flujo por conexiones. El trazo queda creado siempre.
    for (const u of unionesRci || []) {
      if (!u.clara) continue;
      // Una tee completa (`unirTodas`) trae 2 emparejamientos: se aplican los dos. El primero
      // parte el tronco y crea el vértice de la unión; el segundo ya llega a ESE vértice, así
      // que no hay nada que partir y queda unido por geometría (sin diálogo).
      for (const cand of u.candidatos) {
        const rama = engine.ramales.find((x) => x.id === cand.rama.id);
        const tronco = engine.ramales.find((x) => x.id === cand.tronco.id);
        if (!rama || !tronco) continue;
        // Re-anclar contra los pts VIVOS: un split anterior en este mismo cierre pudo partir el
        // tronco y mover sus índices de segmento. Si el punto ya cae en un extremo/vértice del
        // tronco partido, `anclaTeeEnTronco` devuelve null y la rama ya está unida.
        const ancla = anclaTeeEnTronco(tronco, u.punto);
        if (!ancla) continue;
        autoSplitJunctionAndSumFlow(engine, rama, {
          tronco: { id: tronco.id },
          punto: u.punto,
          vertice: ancla.vertice,
          segmento: ancla.segmento,
        });
      }
    }
    // Unión ambigua: UNA sola decisión al terminar el trazo. El trazo YA quedó creado y
    // editable; el punto se resalta (renderJunctions lo dibuja mientras esté pendiente) y el
    // visor abre el diálogo con las uniones posibles (elegir parte el tronco elegido; «no
    // conectar» deja los trazos sin unir).
    const ambigua = (unionesRci || []).find((u) => !u.clara);
    if (ambigua) {
      const etiquetaDe = (id: string) => engine.ramales.find((x) => x.id === id)?.label || id;
      const opciones: string[] = [];
      const candidatosDecision = ambigua.candidatos.map((c) => ({
        ramaId: c.rama.id,
        troncoId: c.tronco.id,
        punto: [...ambigua.punto],
        vertice: c.vertice,
        segmento: c.segmento,
        etiqueta: `${etiquetaDe(c.rama.id)} + ${etiquetaDe(c.tronco.id)}`,
      }));
      for (const c of candidatosDecision)
        if (!opciones.includes(c.etiqueta)) opciones.push(c.etiqueta);
      engine._teeRciPendiente = {
        punto: [...ambigua.punto],
        ramalId: r.id,
        candidatos: candidatosDecision,
      };
      engine.triggerTeeDecision({ punto: [...ambigua.punto], opciones });
    }
    return true;
  }
  const ramaTee = tee && engine.ramales.find((x) => x.id === tee.rama.id);
  if (autoSplitJunctionAndSumFlow(engine, ramaTee || r, ramaTee && tee ? tee : undefined)) {
    engine.ramales = engine.ramales.filter((x) => x.id !== r.id);
    engine.activeRamal = null;
    engine.render();
    return false;
  }
  return true;
}
