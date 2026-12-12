import { distToPolyline } from '../lib/shared/geometry';
import type { Tramo } from '../context/tramosReducer';

/** Ramal sanitario con lo que la búsqueda de extremo necesita: id/etiqueta, geometría y flujo. Ej: {id:'T1RS1', pts:[[0,0],[10,0]]}. */
export interface RamalSanExtremo {
  id: string;
  label?: string;
  tipo?: string;
  pts?: number[][];
  fin?: string;
  padre?: string | null;
  _tribReversed?: boolean;
}

/** Bajante con lo que la búsqueda de extremo necesita: posición, dirección y puntero de descarga. Ej: {id:'B1', x:100, y:50, direccion:'baja'}. */
export interface BajanteSanExtremo {
  id: string;
  x?: number;
  y?: number;
  direccion?: string;
  descargaEnId?: string | null;
}

/** Índices del plan que la búsqueda de extremo consulta (construidos por buildSanConnectivity). Ej: mergeSiblingPairs lleva los pares de alimentadores de un mismo merge que nunca deben enlazarse directo. */
export interface ContextoExtremoSan {
  bajantes: BajanteSanExtremo[];
  recibePorBajante: ReadonlyMap<string, ReadonlySet<string>>;
  ramales: RamalSanExtremo[];
  ramalPorId: ReadonlyMap<string, RamalSanExtremo>;
  ramalPorLabel: ReadonlyMap<string, RamalSanExtremo>;
  mergeSiblingPairs: ReadonlySet<string>;
  tramoFinByKey: ReadonlyMap<string, string>;
  planId: string | number;
}

/** Conexión encontrada en un extremo: bajante receptor o ramal que toca el punto, para que el llamante sepa si el receptor es bajante o ramal. Ej: {type:'bajante', id:'B1'} o {type:'ramal', id:'RS1'}. */
export type ConexionExtremoSan = { type: 'bajante'; id: string } | { type: 'ramal'; id: string };

/** Busca receptores en un extremo de descarga: primero el bajante que lo recibe (explícito o a <2.0) y, si no, TODOS los ramales que tocan el punto (no solo el más cercano), para no soltar un padre en uniones a mitad de cuerpo. Ej: tributario que se une a mitad de cuerpo → el anfitrión y su propio extremo, ambos. */
export function buscarConexionesExtremo(
  pt: number[],
  r: RamalSanExtremo,
  pStart: number[],
  pEnd: number[],
  ctx: ContextoExtremoSan,
): ConexionExtremoSan[] {
  // Devuelve TODOS los ramales que tocan pt (no solo el más cercano) — una unión donde un
  // tributario se une a mitad de cuerpo de un ramal existente deja TANTO el punto de corte
  // del ramal existente truncado COMO el extremo propio del tributario en la coordenada
  // exacta del inicio del ramal auto-creado aguas abajo. Elegir solo el más cercano
  // (comportamiento viejo, empates resueltos por orden de array) soltaba silenciosamente uno
  // de los dos padres del grafo de conectividad, subestimando el UD acumulado del ramal
  // auto-creado.
  for (const b of ctx.bajantes) {
    const isDischargingIntoR =
      b.descargaEnId &&
      (b.descargaEnId === `${ctx.planId}|${r.id}` ||
        b.descargaEnId === r.id ||
        (r.label && (b.descargaEnId === `${ctx.planId}|${r.label}` || b.descargaEnId === r.label)));
    if (isDischargingIntoR) continue;

    const recibe = b.id ? ctx.recibePorBajante.get(b.id) : undefined;
    const isExplicit = !!recibe && (recibe.has(r.id) || (!!r.label && recibe.has(r.label)));
    const dist = Math.hypot(pt[0] - b.x!, pt[1] - b.y!);
    if (isExplicit) {
      const otherPt = pt === pEnd ? pStart : pEnd;
      const otherDist = Math.hypot(otherPt[0] - b.x!, otherPt[1] - b.y!);
      if (dist < otherDist) return [{ type: 'bajante' as const, id: b.id }];
      continue;
    }
    // Un bajante de SUBIDA no es un drenaje geométrico — el agua sube por él, no
    // descarga ahí. Solo los bajantes 'baja' (o sin dirección definida) cuentan como
    // drenaje para la propagación de UD.
    if (b.direccion === 'sube') continue;
    if (dist < 2.0) {
      return [{ type: 'bajante' as const, id: b.id }];
    }
  }
  const matches: { type: 'ramal'; id: string }[] = [];
  // Candidatos co-sumidero descartados (todos descargan en este mismo punto): si `r` es
  // tributario y NADIE lo recibe, se cuelga del mejor candidato para que su UD no se
  // pierda del total (yee doble en cluster sin salida, orig. usuario).
  const cosinkSkipped: Array<{ id: string; tipo?: string }> = [];
  for (const rx of ctx.ramales) {
    if (rx.id === r.id) continue;
    if (!rx.pts || rx.pts.length < 2) continue;
    if (ctx.mergeSiblingPairs.has([r.id, rx.id].sort().join('|'))) continue;
    const dist = distToPolyline(pt, rx.pts);
    if (dist < 2.0) {
      // Desempate de co-sumideros: si el punto de descarga de `r` coincide con el extremo
      // de DESCARGA de rx (el propio rx también descarga en la misma coordenada, p. ej. un
      // ramal invertido y otro normal encontrándose en un punto), enlazarlos en ambas
      // direcciones formaría un ciclo que diverge el punto fijo (y sobrecuenta el UD). El
      // ramal con `fin` (continúa a otro elemento, p. ej. un bajante) es la continuación y
      // sí recibe; un co-sumidero sin `fin` es un extremo muerto — no puede recibir.
      // El orden de dibujo (la flecha) es la fuente de verdad del flujo; `_tribReversed`
      // solo lo invierte cuando el motor lo fijó explícitamente. Una heurística de
      // "bajante más cercano" volteaba ramales bien dibujados y rompía el enlace
      // aguas abajo (RS5→RS3 perdía las UDs de RS5).
      const rxDownstreamPt = rx._tribReversed ? rx.pts[0] : rx.pts[rx.pts.length - 1];
      const touchesRxDischarge =
        Math.hypot(pt[0] - rxDownstreamPt[0], pt[1] - rxDownstreamPt[1]) < 2.0;
      const rxFin = rx.fin || ctx.tramoFinByKey.get(`${rx.id}-${ctx.planId}`) || '';
      if (touchesRxDischarge) {
        // Co-sumideros: un ramal que TAMBIÉN descarga en este punto solo puede recibir si
        // su `fin` continúa a un elemento FUERA del punto (p. ej. un bajante). Si no tiene
        // `fin` es un extremo muerto, y si su `fin` referencia a OTRO ramal que toca este
        // mismo punto (conexión tipeada por el usuario) es igual un sumidero aquí — dejarlo
        // recibir formaría un ciclo (RS1↔RS4) que infla o rompe la propagación.
        // El .some original aceptaba CUALQUIER ramal cuyo id o label fuera rxFin:
        // se miran los dos candidatos por índice (id y label) y basta con que uno
        // cumple la geometría.
        const finIsRamalAtPt =
          !!rxFin &&
          [ctx.ramalPorId.get(rxFin), ctx.ramalPorLabel.get(rxFin)].some(
            (o) => !!o && o.pts && o.pts.length >= 2 && distToPolyline(pt, o.pts) < 2.0,
          );
        if (!rxFin || finIsRamalAtPt) {
          if (r.tipo === 'tributario') cosinkSkipped.push({ id: rx.id, tipo: rx.tipo });
          continue;
        }
      }
      matches.push({ type: 'ramal' as const, id: rx.id });
    }
  }
  // Tributario sin receptor (todos los candidatos muertos sin `fin`): cuelga del padre
  // declarado si está entre ellos, si no del primer tronco, si no del primer brazo.
  // Sin esto su UD desaparecía del total (no se muestra en ninguna fila de diseño).
  if (r.tipo === 'tributario' && matches.length === 0 && cosinkSkipped.length > 0) {
    const pick =
      cosinkSkipped.find((c) => c.id === r.padre) ||
      cosinkSkipped.find((c) => c.tipo !== 'tributario') ||
      cosinkSkipped[0];
    if (pick) matches.push({ type: 'ramal' as const, id: pick.id });
  }
  return matches;
}

/** Ramales principales conectados (vía BFS transitivo) a una clave, para el mapa visible de conexiones. Ej: cadena A→B→C de ramales → desde A devuelve B y C, no solo B. */
export function vecinosConectados(
  startKey: string,
  adj: Record<string, Set<string>>,
  tramoPorClave: ReadonlyMap<string | number, Tramo>,
): string[] {
  const results = new Set<string>();
  const visited = new Set<string>();
  const queue = [startKey];
  visited.add(startKey);

  while (queue.length > 0) {
    const node = queue.shift()!;
    if (node !== startKey) {
      const tr = tramoPorClave.get(node);
      const isMainRamal = tr && tr.tipo === 'ramal' && !tr.esBajante;
      if (isMainRamal) {
        results.add(node);
      }
    }
    for (const neighbor of adj[node] || new Set<string>()) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push(neighbor);
      }
    }
  }

  return Array.from(results);
}
