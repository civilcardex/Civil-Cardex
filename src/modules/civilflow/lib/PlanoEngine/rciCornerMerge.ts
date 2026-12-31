import type { IPlanoEngineCore, PlanoRamal } from './PlanoState.ts';
import { distToPolyline } from '../shared/geometry.ts';
import { construirUnionExtremo } from './mergeExtremeOrientation.ts';
import { angleAtHalfLength } from './drawingAngles.ts';
import { _midpoint } from './drawingUtils.ts';
import { calculateRamalLength } from './ramalMeasure.ts';
import { esEtiquetaRociador, ramalConRociadores } from './RCIAutoDraw.ts';
import { ACC_ABBR } from '../../utils/accessoryAbbreviations.ts';
import { bajanteEnPunto } from '../../utils/bajanteLocal.ts';

// Coincidencia de puntas en el plano, igual que al pintar la esquina. No depende del zoom.
const TOL = 0.5;
const coincide = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]) < TOL;
// Abreviaturas de accesorio guardadas en ini/fin (ej: «C90C»): el extractor rci (Red Contra
// Incendio) NO las lee como nombre propio — vive en utils/rci/extractNetwork/nodes.ts.
const ABREVS_ACC = new Set(Object.values(ACC_ABBR).map((a) => a.toUpperCase()));
type Punta = { r: PlanoRamal; inicio: boolean; vecino: number[] };

function unirEsquina(engine: IPlanoEngineCore, punto: number[], piso: string): boolean {
  const puntas: Punta[] = [];
  const delPiso = (r: PlanoRamal) =>
    r.net === 'rci' && r.pts?.length >= 2 && (!piso || !r.piso || r.piso === piso);
  for (const r of engine.ramales) {
    if (!delPiso(r)) continue;
    if (coincide(r.pts[0], punto)) puntas.push({ r, inicio: true, vecino: r.pts[1] });
    if (coincide(r.pts.at(-1)!, punto)) puntas.push({ r, inicio: false, vecino: r.pts.at(-2)! });
    if (puntas.length > 2) return false;
  }
  if (puntas.length !== 2) return false;
  /* Punta con nombre PROPIO digitado (ini/fin que el extractor lee como nudo definido):
   * fusionar la borraría — el segundo ramal se splicea y su extremo se interioriza.
   * Misma regla que nombrePropioDe (extractNetwork/nodes.ts): texto no vacío que no es
   * etiqueta de rociador, abreviatura de accesorio (ACC_ABBR), código de ramal rci ni
   * código de montante rci. Se replica el conjunto mínimo aquí (ACC_ABBR + esEtiqueta ya
   * importados) porque crearNombresPropios trabaja sobre TrazoDib del extractor, no sobre
   * PlanoRamal del motor. Ej: fin «B» bloquea; fin «C90C» o «RRCI2» fusiona igual. */
  const internos = new Set<string>(ABREVS_ACC);
  for (const r of engine.ramales)
    if (delPiso(r)) internos.add(String(r.label || r.id || '').toUpperCase());
  for (const n of engine.bajantes)
    if (n.net === 'rci' && n.tipo === 'montante') internos.add(String(n.code || '').toUpperCase());
  for (const g of engine.crossFloorGhosts ?? [])
    if (g.net === 'rci') internos.add(String(g.code || '').toUpperCase());
  for (const { r, inicio } of puntas) {
    const digitado = String((inicio ? r.ini : r.fin) || '').trim();
    if (digitado && !esEtiquetaRociador(digitado) && !internos.has(digitado.toUpperCase()))
      return false;
  }
  // Mantener el código y el sentido del ramal sembrado aunque la vertical se cargue primero.
  if (!ramalConRociadores(puntas[0].r) && ramalConRociadores(puntas[1].r)) puntas.reverse();
  const [a, b] = puntas;
  const host = a.r;
  const otro = b.r;
  if (host === otro || (host.piso && otro.piso && host.piso !== otro.piso)) return false;
  if (host.diametro && otro.diametro && host.diametro !== otro.diametro) return false;
  if (host.material && otro.material && host.material !== otro.material) return false;
  for (const { r, inicio } of puntas) {
    if (r.tipo !== 'ramal' || r.copiaPiso || r.ramalFinalDerivacion) return false;
    const extremo = inicio ? r.accesorioInicio : r.accesorioFin;
    const medio = r.accMed?.[`accMed${inicio ? 0 : r.pts.length - 1}`];
    for (const acc of [extremo, medio]) {
      if (acc && !['codo90rc', 'codo90rm', 'codo90rl', 'codos_90_std', 'codos_90_rl'].includes(acc))
        return false;
    }
    if (inicio ? r.aparatoInicio : r.aparatoFin) return false;
  }
  const [x, y] = a.inicio ? host.pts[0] : host.pts.at(-1)!;
  const ax = a.vecino[0] - x,
    ay = a.vecino[1] - y;
  const bx = b.vecino[0] - x,
    by = b.vecino[1] - y;
  const la = Math.hypot(ax, ay),
    lb = Math.hypot(bx, by);
  // Admite la desviación de hasta 1° de un trazo guardado sin girar la tee del otro extremo.
  if (la < TOL || lb < TOL || Math.abs(ax * bx + ay * by) > la * lb * Math.sin(Math.PI / 180))
    return false;
  /* Un montante/gabinete ocupa el punto: cada ramal termina en él, no se fusionan en un codo. */
  if (bajanteEnPunto(engine, punto, { net: 'rci' })) return false;
  if (
    engine.ramales.some(
      (r) => r !== host && r !== otro && delPiso(r) && distToPolyline(punto, r.pts) < TOL,
    )
  )
    return false;
  return empalmar(engine, a, b);
}

function empalmar(engine: IPlanoEngineCore, a: Punta, b: Punta): boolean {
  const host = a.r;
  const otro = b.r;
  const plan = construirUnionExtremo({
    modo: b.inicio
      ? a.inicio
        ? 'nStart-eStart'
        : 'nStart-eEnd'
      : a.inicio
        ? 'nEnd-eStart'
        : 'nEnd-eEnd',
    ptsAnfitrion: host.pts,
    accMedAnfitrion: host.accMed,
    accesorioInicioAnfitrion: host.accesorioInicio,
    accesorioFinAnfitrion: host.accesorioFin,
    ptsEntrantes: otro.pts,
    entrante: otro,
    esRci: true,
    conservarGeometria: true,
  });
  if (!plan) return false;
  const clave = `accMed${plan.junctionIdx}`;
  plan.accMedNuevo[clave] ||= 'codo90rc';
  const lejano = plan.extremoLejano;
  const lado = lejano.lado;
  host.pts = plan.mergedPts;
  host.accMed = plan.accMedNuevo;
  host[lado] = b.inicio ? otro.fin : otro.ini;
  host[a.inicio ? 'accesorioInicio' : 'accesorioFin'] = lejano.accesorio;
  host[a.inicio ? 'diametroInicio' : 'diametroFin'] = lejano.diametro;
  host[a.inicio ? 'aparatoInicio' : 'aparatoFin'] = lejano.aparato;
  host[a.inicio ? 'sifonLabelIni' : 'sifonLabelFin'] = lejano.sifon;
  if (host.extremosEtiquetas || lejano.etiqueta) {
    host.extremosEtiquetas = { ...host.extremosEtiquetas, [lado]: lejano.etiqueta };
  }
  host.diametro ||= otro.diametro;
  host.material ||= otro.material;
  host.mergesFrom ??= otro.mergesFrom;
  host.piso ||= otro.piso;
  host.totalL = calculateRamalLength(host.pts, engine);
  if (!host.labelMoved) {
    [host.labelX, host.labelY] = _midpoint(host.pts);
    host.labelAngle = angleAtHalfLength(host.pts);
  }
  engine.ramales.splice(engine.ramales.indexOf(otro), 1);
  reemplazarReferencias(engine, otro.id, host.id);
  return true;
}

function reemplazarReferencias(engine: IPlanoEngineCore, origen: string, destino: string): void {
  for (const r of engine.ramales) {
    if (r.net !== 'rci') continue;
    if (r.padre === origen) r.padre = destino;
    if (r.ini === origen) r.ini = destino;
    if (r.fin === origen) r.fin = destino;
    if (r.mergesFrom?.[0] === origen) r.mergesFrom[0] = destino;
    if (r.mergesFrom?.[1] === origen) r.mergesFrom[1] = destino;
  }
  for (const n of engine.bajantes) {
    if (n.net !== 'rci') continue;
    for (const key of ['alimentaIds', 'recibeDeIds'] as const) {
      if (n[key]?.includes(origen))
        n[key] = [...new Set(n[key].map((id) => (id === origen ? destino : id)))];
    }
  }
  if (engine.selId === origen) engine.selId = destino;
  if (engine.multiSel?.includes(origen)) {
    engine.multiSel = [...new Set(engine.multiSel.map((id) => (id === origen ? destino : id)))];
  }
}

/** Une las esquinas de dos brazos al editar o abrir un plano. Por ejemplo, el tramo
 * vertical desde una tee queda en el mismo ramal que la horizontal con rociadores. */
export function fusionarCodosRci(engine: IPlanoEngineCore, trazos = engine.ramales): boolean {
  if (engine._teeRciPendiente) return false;
  const extremos = trazos
    .filter((r) => r.net === 'rci' && r.pts?.length >= 2)
    .flatMap((r) => [r.pts[0], r.pts.at(-1)!].map((punto) => ({ punto, piso: r.piso })));
  let cambio = false;
  for (const { punto, piso } of extremos) {
    if (unirEsquina(engine, punto, piso)) cambio = true;
  }
  return cambio;
}

/** Revisa también las piezas creadas por una tee en el mismo gesto. Por ejemplo,
 * al dibujar una vertical entre dos horizontales, cada punta puede cerrar un codo. */
export function cerrarCodosRci(
  engine: IPlanoEngineCore,
  ramal: PlanoRamal,
  cantidadAnterior: number,
): boolean {
  if (ramal.net !== 'rci') return false;
  const nuevos = engine.ramales.slice(cantidadAnterior).filter((r) => r !== ramal);
  if (!fusionarCodosRci(engine, [ramal, ...nuevos])) return false;
  engine._emitSelect(engine.ramales.find((r) => r.id === engine.selId) ?? null);
  return true;
}

/** Tipos de codo de plano que el auto-codo podía estampar sobre una vertical. */
const CODOS_DE_PLANO = new Set([
  'codo90rc',
  'codo90rm',
  'codo90rl',
  'codos_90_std',
  'codos_90_rl',
  'codo45',
  'codo45rc',
  'codos_45',
]);

/** Limpia los codos de plano estampados en un punto ocupado por un bajante/montante/gabinete
 *  rci: en una vertical el ramal TERMINA, no hay codo. Sana datos guardados por el auto-codo
 *  viejo (cuyo ini/fin «C90C» también se limpia para que la autodetección escriba el código real).
 *  Ej: RRCI6 con accesorioInicio 'codo90rc' en el centro de MRCI1 → queda sin accesorio.
 *  @returns true si cambió algún ramal. */
export function limpiarCodosEnBajantes(engine: IPlanoEngineCore): boolean {
  let cambio = false;
  const esCodoEnBajante = (acc: string | undefined, pt: number[] | undefined): boolean =>
    !!acc && CODOS_DE_PLANO.has(acc) && !!pt && bajanteEnPunto(engine, pt, { net: 'rci' });
  for (const r of engine.ramales) {
    if (r.net !== 'rci' || !r.pts || r.pts.length < 2) continue;
    const accIni = r.accesorioInicio;
    if (accIni && esCodoEnBajante(accIni, r.pts[0])) {
      if (r.ini === ACC_ABBR[accIni]) r.ini = '';
      r.accesorioInicio = '';
      cambio = true;
    }
    const accFin = r.accesorioFin;
    if (accFin && esCodoEnBajante(accFin, r.pts[r.pts.length - 1])) {
      if (r.fin === ACC_ABBR[accFin]) r.fin = '';
      r.accesorioFin = '';
      cambio = true;
    }
    if (!r.accMed) continue;
    for (const k of Object.keys(r.accMed)) {
      const m = /^accMed(\d+)$/.exec(k);
      if (!m) continue;
      if (esCodoEnBajante(r.accMed[k], r.pts[parseInt(m[1], 10)])) {
        delete r.accMed[k];
        cambio = true;
      }
    }
  }
  return cambio;
}
