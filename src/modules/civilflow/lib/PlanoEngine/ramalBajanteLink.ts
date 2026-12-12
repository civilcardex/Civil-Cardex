import { esCaja, puedeConectarRamalABajante } from './bajanteRules.ts';
import type { PlanoBajante, PlanoRamal, IPlanoEngineCore } from './PlanoState.ts';

/** Destino resuelto para un extremo de ramal: el bajante elegido, el primer rechazo de la guard central (para alertar) y si hubo candidatos. Ej: extremo a 0.3 de un bajante → ese bajante, sin rechazo. */
export interface ResolucionDestinoBajante {
  bajante: PlanoBajante | undefined;
  primerRechazo: ReturnType<typeof puedeConectarRamalABajante> | null;
  hayCandidatos: boolean;
}

/** Busca el bajante de un extremo de ramal entre los que están a su alcance: el
 *  primero en el orden de la lista ya asociado al ramal o aceptado por la guard
 *  central, porque un candidato cercano puede rechazar. Ej: montante que no admite tributarios primero → se salta al siguiente aceptado. */
export function resolverDestinoBajante(
  engine: IPlanoEngineCore,
  r: PlanoRamal,
  ep: number[],
  esLlegada: boolean,
  fantasmasDesplazados: ReadonlySet<string>,
  lvl: string,
): ResolucionDestinoBajante {
  const TOLLERANCE = 0.5;
  // Candidatos por distancia (la tolerancia cubre el radio del símbolo; en CAJAS el
  // _circ es la semidiagonal del cuadro — la asociación usa el SEMILADO para no alcanzar
  // elementos vecinos y acabar validando el trazo contra el bajante equivocado).
  const cands = engine.bajantes.filter((b) => {
    if (b.net !== r.net || engine._hiddenNets.has(b.net)) return false;
    // El canal NUNCA es candidato (orig. usuario): su _circ cubre media longitud — sin esta
    // exclusión, cualquier extremo dentro de su zona se "autoconectaba" al canal a distancia
    // y el canal (tratado como bajante) se llenaba hasta disparar "Bajante completo". La
    // relación ramal↔canal vive en esCanalId, no en recibeDeIds/alimentaIds del canal.
    if (b.tipo === 'canal') return false;
    const circ = b._circ?.r || 8 * engine.zoom;
    const rimTol = (esCaja(b) ? circ / Math.SQRT2 : circ) / (engine.zoom || 1) + TOLLERANCE;
    if (fantasmasDesplazados.has(b.id)) {
      const disp = b.desplazamientos?.[lvl];
      const bx = b.x + (disp?.dx || 0);
      const by = b.y + (disp?.dy || 0);
      return Math.hypot(bx - ep[0], by - ep[1]) < rimTol;
    }
    return Math.hypot(b.x - ep[0], b.y - ep[1]) < rimTol;
  });
  // Elegir el PRIMER candidato cuya guard central acepte el trazo — con cajas y vecinos
  // en el mismo punto, el primer candidato por orden de array puede rechazar (p.ej. un
  // montante que no admite tributarios) mientras el correcto (la caja) sí lo hace.
  let baj: (typeof engine.bajantes)[number] | undefined;
  let firstCheck: ReturnType<typeof puedeConectarRamalABajante> | null = null;
  for (const c of cands) {
    if (c.recibeDeIds.includes(r.id) || c.alimentaIds?.includes(r.id)) {
      baj = c;
      break;
    }
    const chk = puedeConectarRamalABajante(c, r, esLlegada ? 'recibe' : 'alimenta');
    if (chk.ok) {
      baj = c;
      break;
    }
    if (!firstCheck) firstCheck = chk;
  }
  return { bajante: baj, primerRechazo: firstCheck, hayCandidatos: cands.length > 0 };
}
