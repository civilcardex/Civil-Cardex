/** Divide el ramal que recibe una conexión para conservar los caminos del agua: parte el anfitrión
 *  en el punto de unión y la pieza aguas abajo carga el caudal y el diámetro combinados.
 *  Ej: tronco [[0,0],[100,0]] con llegada en [50,0] → upstream [[0,0],[50,0]] y downstream [[50,0],[100,0]]. */

import { allocTributaryNumber, relabelTribChain } from './PlanoState.ts';
import type { PlanoRamal, IPlanoEngineCore } from './PlanoState.ts';
import {
  normalizeTribPadresAt,
  healedPadreId,
  normalizeTribPadresAtPoint,
} from './tribParentNormalize';
import { ramalNormalEnPunto } from './junctionHost.ts';
import {
  TOL,
  sameNetGroup,
  endpointsDeUnion,
  seleccionarAnfitrion,
  validarCandidatoDeCorte,
} from './junctionCandidates.ts';
import { aplicarCorteDeUnion } from './junctionPieces.ts';

// Cuando el extremo de un ramal recién terminado (o arrastrado) cae a mitad del cuerpo de un
// ramal EXISTENTE — una tee T/Y de verdad, no una unión extremo-con-extremo — se divide ese
// ramal existente en la unión en una porción aguas arriba (conservada, sin cambios) y un ramal
// nuevo aguas abajo que carga el caudal combinado: diámetro = el mayor de los dos ramales que
// convergen, uc = su suma. Aplica uniformemente a todas las redes (san/ll acumulan UC, af/ac/gas
// acumulan su propia cifra de carga — todas en el mismo campo genérico `uc`), igual que un
// diseño hidráulico real aumenta el tamaño/calificación de la tubería después de un punto de
// confluencia, en vez de asumir que la calificación del tramo aguas arriba sigue valiendo más
// allá. Solo se maneja el caso de cuerpo medio — una unión extremo-con-extremo no tiene "resto
// del recorrido" más allá de la unión que dividir, así que no hay nada que auto-crear ahí.
// Unión tributario-a-tributario de AC/AF/gas: permitida solo cuando el tributario destino
// comparte el MISMO ramal padre seleccionado (el elegido en la barra lateral). Lo usan todas las
// guardias de dibujo para que una unión del mismo padre nunca se bloquee y una de padre
// distinto siempre alerte.

/** Cuando una tubería nueva aterriza en el MEDIO de otra, la parte en dos: la pieza de aguas
 *  abajo se queda con el caudal y el diámetro acumulados (los cálculos no pierden lo anterior).
 *  Ej: T1RS1 (4") aterriza en [20,0] sobre RS1 [[0,0],[40,0]] (2") → downstream con diámetro 4". */
export function autoSplitJunctionAndSumFlow(
  engine: IPlanoEngineCore,
  incoming: PlanoRamal,
  tee?: { tronco: { id: string }; punto: number[]; vertice: number | null; segmento: number },
): boolean {
  if (!incoming.pts || incoming.pts.length < 2) return false;
  const vieneDeGuia = !!(engine as unknown as { _guideTributary?: boolean })._guideTributary;
  const admitirVerticeRecto = incoming.net === 'rci' || (vieneDeGuia && incoming.tipo === 'ramal');
  const endpoints = endpointsDeUnion(engine, incoming, tee);
  for (const ep of endpoints) {
    // ¿El punto coincide TAMBIÉN con el vértice de un ramal normal? Entonces la
    // conexión real es ramal-a-ramal; un tributario que comparte ese vértice (p.ej.
    // porque aterrizó ahí antes) no debe disparar "Los ramales no se conectan a
    // tributarios" al extender el ramal desde ese extremo.
    const normalRamalId = ramalNormalEnPunto({
      ramales: engine.ramales,
      entrante: incoming,
      punto: ep,
    });
    const alsoNormalRamalHere = !!normalRamalId;
    // Selección pura del anfitrión (junctionHost, sin mutación): se re-pide tras cada
    // descarte por validación, y tras un corte el próximo extremo vuelve a escanear
    // los ramales ya partidos (nunca candidatos obsoletos). Aquí solo se aplica.
    const excluidos = new Set<string>();
    for (;;) {
      const decision = seleccionarAnfitrion(
        engine,
        incoming,
        ep,
        tee,
        admitirVerticeRecto,
        excluidos,
      );
      if (!decision) break;
      const existing = decision.host;
      if (decision.kind === 'endpoint') {
        // Unión extremo-con-extremo o en una esquina — no es una tee de cuerpo medio,
        // así que no hay nada que dividir, pero un tributario que aterriza aquí debe ser su propio
        // padre y nada más. Sin esto, LLEGAR a un vértice del ramal equivocado (a diferencia de
        // empezar ahí, o chocar contra su cuerpo a mitad de recorrido) quedaba sin verificar — la
        // validación de snap al dibujar solo dispara mientras se coloca un punto fresco, y puede
        // fallarla si el snap de ángulo movió el clic un poco fuera del vértice exacto antes de
        // que corriera ese chequeo; esto es la última palabra, verificada directamente contra la
        // posición real del extremo del ramal terminado.
        if (incoming.tipo === 'tributario') {
          // Ítem 7/2/3: un tributario puede unirse al extremo de OTRO tributario en cualquier
          // red (no solo af/ac/gas), sin exigir el mismo ramal padre — para dibujar un tributario
          // conectado a otro tributario. El símbolo de la unión lo genera el flujo AccesorioModal.
          const tribToTribOk = existing.tipo === 'tributario';
          // Regla del usuario: si hay RAMAL (tronco) en el punto, ese es el padre de TODOS los
          // tributarios del punto; solo trib-trib aislado adopta el padre del otro.
          if (normalRamalId) {
            normalizeTribPadresAt(engine, ep, normalRamalId, sameNetGroup, TOL);
          } else if (tribToTribOk) {
            incoming.padre = existing.padre;
            // La cadena del incoming re-etiqueta con la raíz ACTUAL (los trib intermedios
            // arrastraban la raíz vieja, orig. usuario).
            relabelTribChain(engine.ramales, incoming.id, (suffix) =>
              allocTributaryNumber(engine, suffix),
            );
            // Todos los tributarios del punto comparten el padre del primero (regla usuario),
            // saneado contra el label (dibujos viejos con padre stale).
            const healedEp = healedPadreId(engine.ramales, existing.id);
            if (healedEp) {
              incoming.padre = healedEp;
              normalizeTribPadresAtPoint(engine, ep, healedEp, existing.net, sameNetGroup, TOL);
            }
          }
          if (incoming.padre && existing.id !== incoming.padre && !tribToTribOk) {
            // Advertencia "Ramal padre incorrecto" inhabilitada (orig. usuario) — el padre se
            // autodetecta; la conexión no se bloquea.
          }
        }
        // Regla del usuario: un RAMAL no se conecta al vértice de un TRIBUTARIO (salvo que el
        // punto sea también vértice de un ramal normal — la conexión real es ramal-a-ramal,
        // ver alsoNormalRamalHere). Retorno bloqueado: el caller revierte/retira el ramal.
        // Los tributarios sí pueden unirse entre sí (tribToTribOk). rci (Red Contra Incendio)
        // no tiene tributarios — todos sus trazos son tramos iguales y la unión siempre pasa.
        else if (
          incoming.tipo === 'ramal' &&
          existing.tipo === 'tributario' &&
          !alsoNormalRamalHere &&
          incoming.net !== 'rci'
        ) {
          engine.triggerAlert('Conexión no permitida', 'Los ramales no se conectan a tributarios.');
          return true;
        }
        excluidos.add(existing.id);
        continue;
      }
      const validacion = validarCandidatoDeCorte(
        engine,
        incoming,
        existing,
        ep,
        decision.segIdx,
        vieneDeGuia,
        excluidos,
      );
      if (validacion === 'bloqueado') return true;
      if (validacion === 'descartado') continue;
      aplicarCorteDeUnion(engine, incoming, existing, decision.corte, ep);
      break;
    }
  }
  return false;
}

export { anclarPuntaDeTee } from './junctionCandidates.ts';
export { canJoinTributario, detectTributaryPadre } from './junctionDetectors.ts';
export { puntoEnCaja, checkRamalAnglesExcludingConnections } from './ramalAngleChecks.ts';
export {
  normalizeTribPadresAt,
  healedPadreId,
  normalizeTribPadresAtPoint,
} from './tribParentNormalize';
export { healTribPadres } from './healTribParents.ts';
