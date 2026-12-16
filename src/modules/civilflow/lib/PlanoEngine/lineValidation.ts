/** Validación del trazo en curso: ángulos permitidos y cruces del último segmento antes de confirmar el punto.
 *  Ej: avance en san (Sanitaria) a 90 grados → rechazado con alerta. */

import type { IPlanoEngineCore } from './PlanoState.ts';
import { checkRamalAngles } from './drawingAngles.ts';
import { barrerCrucesUltimoSegmento } from './lineCrossings.ts';
import { calculateRamalLength } from './ramalMeasure.ts';
import { checkCrossRamalAngle } from './finishRamal';
import { detectarCanalEnExtremos } from './channelAssociation';
import { puntoEnCaja } from './junctionAutoSplit.ts';
import { clasificarTeeDibujo, clasificarUnionesRci } from './intersectionTrim.ts';
import { cercaExtremoRci } from './rciEndJunction.ts';

/** Etapa de VALIDACIÓN de ángulos del trazo en curso: devuelve true si se rechaza (ya alertó);
 *  un extremo conectado a ramal, bajante o caja no se valida, manda la geometría existente.
 *  Ej: trazo san (Sanitaria) [[0,0],[100,0]] y cursor [100,100] → true y alerta «Ángulo no recomendado». */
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

/** Resultado de validar el cruce: salir sin confirmar, o seguir con el punto ya agregado al ramal.
 *  Ej: cruce por el medio de otro ramal → salir true. */
export interface ResultadoCruce {
  salir: boolean;
  conectandoTee: boolean;
}

/** Valida el cruce del segmento nuevo y, si pasa, confirma el punto en el ramal en curso.
 *  La unión ambigua de rci (Red Contra Incendio) no se decide aquí: sigue al terminar el trazo.
 *  Ej: cruzar otro ramal por el medio → salir true con alerta y sin agregar el punto. */
export function validarCruceYConfirmar(
  engine: IPlanoEngineCore,
  pt: { x: number; y: number },
): ResultadoCruce {
  const propuesta = {
    ...engine.activeRamal!,
    id: engine.activeRamal!.id ?? '',
    piso: String(engine.nivelActual?.n ?? ''),
    pts: [...engine.activeRamal!.pts, [pt.x, pt.y]],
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
    return { salir: true, conectandoTee: false };
  }
  // Una tee confirmable no es un cruce. Los demás encuentros se validan normalmente.
  // La detección/barrido vive en lineCrossings; cajas, tributario y aviso quedan aquí.
  {
    const ppts = engine.activeRamal!.pts;
    const lastIdx = ppts.length - 1;
    if (lastIdx >= 0) {
      const segStart = ppts[lastIdx];
      const segEnd = [pt.x, pt.y] as number[];
      const { contactos } = barrerCrucesUltimoSegmento({
        segStart,
        segEnd,
        net: engine.activeRamal!.net,
        piso: propuesta.piso,
        idRamalActivo: engine.activeRamal!.id,
        ramales: engine.ramales,
      });
      for (const contacto of contactos) {
        const r = contacto.ramal;
        const hit = contacto.punto;
        const eximeRci =
          esRci &&
          paresUnionRci.some(
            (p) =>
              (r.id === p.ids[0] || r.id === p.ids[1]) &&
              Math.hypot(hit[0] - p.punto[0], hit[1] - p.punto[1]) < 0.5,
          );
        if (
          !eximeRci &&
          union.tee &&
          (r.id === union.tee.rama.id || r.id === union.tee.tronco.id) &&
          Math.hypot(hit[0] - union.tee.punto[0], hit[1] - union.tee.punto[1]) < 0.5
        )
          continue;
        // Entrar a la misma caja no es cruzar: el cruce que cae dentro del cuadro de
        // una caja de la red (los trazos solo entran a ella, no se conectan entre sí)
        // no dispara la alerta.
        if (!puntoEnCaja(engine, hit, engine.activeRamal!.net)) {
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
              return { salir: true, conectandoTee: false };
            }
          } else {
            engine.triggerAlert(
              'Cruce de líneas no permitido',
              'El trazo cruza otro trazo de la misma red. No se permite el cruce de líneas en la misma cota de dibujo.',
            );
            return { salir: true, conectandoTee: false };
          }
        }
      }
    }
  }
  const conectandoTee = !!union.tee;
  engine.activeRamal!.pts.push([pt.x, pt.y]);
  engine.activeRamal!.totalL = calculateRamalLength(engine.activeRamal!.pts, engine);

  // Chequeo de tee entre ramales: validar el ángulo entre el ramal activo y cualquier ramal
  // existente. Ramal de canal (orig. usuario): sale del canal a cualquier ángulo y aterriza
  // donde sea — sin validación de ángulo de cruce/llegada.
  {
    const ppts = engine.activeRamal!.pts;
    const lastIdx = ppts.length - 1;
    const esCanalActivo = !!detectarCanalEnExtremos(engine, ppts).canal;
    if (
      !esCanalActivo &&
      lastIdx >= 1 &&
      !checkCrossRamalAngle(engine, ppts[lastIdx - 1], ppts[lastIdx], engine.activeRamal!.id || '')
    ) {
      engine.activeRamal!.pts.pop();
      engine.activeRamal!.totalL = calculateRamalLength(engine.activeRamal!.pts, engine);
      engine._markDirty();
      engine.render();
      return { salir: true, conectandoTee: false };
    }
    // Primer segmento: el punto de conexión es pts[0], así que se pasa pts[1] como pA y pts[0]
    // como pB
    if (
      !esCanalActivo &&
      lastIdx >= 2 &&
      !checkCrossRamalAngle(engine, ppts[1], ppts[0], engine.activeRamal!.id || '')
    ) {
      engine.activeRamal!.pts.pop();
      engine.activeRamal!.totalL = calculateRamalLength(engine.activeRamal!.pts, engine);
      engine._markDirty();
      engine.render();
      return { salir: true, conectandoTee: false };
    }
  }
  return { salir: false, conectandoTee };
}
