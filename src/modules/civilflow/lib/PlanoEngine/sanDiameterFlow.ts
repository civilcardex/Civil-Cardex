import { distToPolyline } from '../shared/geometry';
import { diamPulgFromLabel } from '../../utils/diamInchesFromLabel.ts';
import type { sanReceptorDiametroPermitido } from './drawingFlow.ts';

/** Propaga en cascada el MAYOR diámetro aguas abajo en sanitaria: si subiste un tramo, todo
 *  receptor directo encadena (RS1→RS2→RS3 converge completo). Dirección hidráulica: un ramal
 *  nunca alimenta a un tributario — el tributario receptor solo recibe de otros tributarios. */
export function propagarSanDiametroAguasAbajo(
  ramales: Parameters<typeof sanReceptorDiametroPermitido>[0],
  ramalId: string,
  bajantes?: Array<{ recibeDeIds?: string[]; alimentaIds?: string[] }>,
): void {
  const start = ramales.find((x) => x.id === ramalId);
  if (!start || !start.pts || start.pts.length < 2) return;
  const TOL = 2.0;
  const esRedSan = (o: { tipo?: string }) => o.tipo === 'ramal' || o.tipo === 'tributario';
  // Dirección hidráulica (orig. usuario): un RAMAL nunca alimenta a un TRIBUTARIO. Un
  // tributario receptor solo recibe de otros tributarios; un ramal receptor recibe de
  // tributarios (trib→ramal) y de la continuación del tronco (ramal→ramal, piezas de split).
  const puedeAlimentar = (feeder: { tipo?: string }, rec: { tipo?: string }): boolean =>
    rec.tipo === 'ramal' || feeder.tipo === 'tributario';
  const mergeSiblingPairs = new Set<string>();
  for (const q of ramales) {
    if (q.mergesFrom) mergeSiblingPairs.add(q.mergesFrom.toSorted().join('|'));
  }
  // Pares co-sumidero: comparten bajante (ambos en recibeDeIds o ambos en alimentaIds).
  const coSumidero = new Set<string>();
  for (const b of bajantes || []) {
    const llegan = b.recibeDeIds || [];
    for (let i = 0; i < llegan.length; i++)
      for (let j = i + 1; j < llegan.length; j++)
        coSumidero.add([llegan[i], llegan[j]].sort().join('|'));
    const nacen = b.alimentaIds || [];
    for (let i = 0; i < nacen.length; i++)
      for (let j = i + 1; j < nacen.length; j++)
        coSumidero.add([nacen[i], nacen[j]].sort().join('|'));
  }
  const esCoSumidero = (a: string, b: string): boolean => coSumidero.has([a, b].sort().join('|'));
  /** Alimentadores de un receptor san (Sanitaria): destino de flujo —con _tribReversed (flag de flujo invertido en tributario) el primero, si no el último— a menos de TOL (2.0) del cuerpo, sin hermanas de mergesFrom (genealogia del split: anfitrion + entrantes) ni co-sumideros.
   *  Ej: RS2 no hermano que descarga a 1.0 del cuerpo de RS1 → alimentador. */
  const feedersOf = (rec: (typeof ramales)[0]): typeof ramales => {
    const out: typeof ramales = [];
    for (const o of ramales) {
      if (o.id === rec.id || o.net !== rec.net || !esRedSan(o)) continue;
      if (!puedeAlimentar(o, rec)) continue;
      if (!o.pts || o.pts.length < 2) continue;
      const oDest = o._tribReversed ? o.pts[0] : o.pts[o.pts.length - 1];
      if (distToPolyline(oDest, rec.pts!) >= TOL) continue;
      if (esCoSumidero(o.id, rec.id)) continue;
      // El `fin` declarado excluye solo si apunta a un TERCERO REMOTO. En uniones de split y
      // trib→trib los fin/ini quedan como referencias cruzadas ENTRE PARTICIPANTES de la misma
      // unión (RS1.fin="RS2", RS2.fin="RS1" apuntándose mutuamente — datos reales del usuario):
      // si el tramo declarado pasa por ESTA MISMA descarga, es contabilidad de la conexión y no
      // excluye. Solo un fin hacia un elemento remoto (co-sumidero al bajante, continuación
      // tipeada) sigue excluyendo.
      const oFin = o.fin || '';
      if (oFin && oFin !== rec.id && oFin !== rec.label) {
        const finT = ramales.find(
          (x) => (x.id === oFin || x.label === oFin) && x.pts && x.pts.length >= 2,
        );
        const finEnLaUnion =
          !!finT?.pts &&
          distToPolyline(oDest, finT.pts) < TOL &&
          distToPolyline(oDest, rec.pts!) < TOL;
        if (!finEnLaUnion) continue;
      }
      if (mergeSiblingPairs.has([o.id, rec.id].sort().join('|'))) continue;
      out.push(o);
    }
    return out;
  };
  const processed = new Set<string>();
  const queue: string[] = [start.id];
  while (queue.length > 0) {
    const curId = queue.shift()!;
    if (processed.has(curId)) continue;
    processed.add(curId);
    const cur = ramales.find((x) => x.id === curId);
    if (!cur || !cur.pts || cur.pts.length < 2) continue;
    const curPulg = diamPulgFromLabel(cur.diametro || '');
    if (curPulg <= 0) continue;
    // Descarga de cur: el destino de flujo; si no toca nada (bandera stale), el otro extremo.
    const destFlow = cur._tribReversed ? cur.pts[0] : cur.pts[cur.pts.length - 1];
    const destOther = cur._tribReversed ? cur.pts[cur.pts.length - 1] : cur.pts[0];
    const destOn = (q: typeof cur): boolean =>
      distToPolyline(destFlow, q.pts!) < TOL || distToPolyline(destOther, q.pts!) < TOL;
    // Receptor: tramo mismo net cuyo cuerpo/extremos toca mi descarga — con la misma regla de
    // dirección (el descargo de un ramal solo puede caer en OTRO ramal; la de un tributario,
    // en ramal o tributario). Dos pasadas: PRIMERO los que NACEN en mi descarga (su origen
    // toca el punto — continuación del tronco, RS3 en la unión RS1|RS2|RS3); si no hay, el
    // más cercano. Sin esto un HERMANO que también llega (RS2, origen lejano) podía ganar el
    // desempate por orden de array y "engullir" el caudal (orig. usuario).
    let receptor: typeof cur | null = null;
    let recD = Infinity;
    for (const q of ramales) {
      if (q.id === cur.id || q.net !== cur.net || !esRedSan(q)) continue;
      if (!puedeAlimentar(cur, q)) continue;
      if (esCoSumidero(cur.id, q.id)) continue;
      if (!q.pts || q.pts.length < 2) continue;
      const d = distToPolyline(destFlow, q.pts);
      if (d >= TOL) continue;
      const qOrigin = q._tribReversed ? q.pts[q.pts.length - 1] : q.pts[0];
      if (Math.hypot(qOrigin[0] - destFlow[0], qOrigin[1] - destFlow[1]) < TOL) {
        // nace aquí: candidato preferente inmediato.
        receptor = q;
        recD = d;
        break;
      }
      if (d < recD) {
        recD = d;
        receptor = q;
      }
    }
    if (!receptor) {
      for (const q of ramales) {
        if (q.id === cur.id || q.net !== cur.net || !esRedSan(q)) continue;
        if (!puedeAlimentar(cur, q)) continue;
        if (esCoSumidero(cur.id, q.id)) continue;
        if (!q.pts || q.pts.length < 2) continue;
        const d = distToPolyline(destOther, q.pts);
        if (d >= TOL) continue;
        const qOrigin = q._tribReversed ? q.pts[q.pts.length - 1] : q.pts[0];
        if (Math.hypot(qOrigin[0] - destOther[0], qOrigin[1] - destOther[1]) < TOL) {
          receptor = q;
          recD = d;
          break;
        }
        if (d < recD) {
          recD = d;
          receptor = q;
        }
      }
    }
    if (!receptor || !destOn(receptor)) continue;
    // El receptor toma el MAYOR de los llegadores que tengan diámetro asignado (orig. usuario,
    // regla vigente en marañas reales): los llegadores sin diámetro NO bloquean — una pieza
    // troncal sin llegadores propios (p. ej. T6RS8) congelaría toda la cadena con la compuerta
    // estricta "todos asignados". Nunca baja: solo escribe si el mayor supera al actual.
    const feeders = feedersOf(receptor);
    let maxPulg = 0;
    let maxLbl = '';
    for (const f of feeders) {
      const p = diamPulgFromLabel(f.diametro || '');
      if (p > maxPulg) {
        maxPulg = p;
        maxLbl = f.diametro || '';
      }
    }
    if (maxPulg > 0) {
      const recPulg = diamPulgFromLabel(receptor.diametro || '');
      // Asigna también al receptor VACÍO (recPulg 0): el caso típico es el trazo nuevo que
      // recibe de llegadores ya asignados.
      if (recPulg < maxPulg) receptor.diametro = maxLbl;
    }
    // El receptor continúa la cadena aguas abajo (subiera o no).
    queue.push(receptor.id);
  }
}
