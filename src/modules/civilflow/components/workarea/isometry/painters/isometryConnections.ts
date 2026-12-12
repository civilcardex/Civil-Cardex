import {
  CODO_CIRC,
  CODO_RADIO,
  agrupaCodos,
  extremosVerticales,
  hayVerticalArriba,
  ladoDelCodo,
  recortaVerticalAlCodo,
  unionDeGrupo,
  unionEnExtremo,
  verticalPasaAlOtroLado,
  type CodoPrep,
} from '../elbowTrim.ts';
import { project, type IsoBajante, type IsoRamal } from '../geometry';
import { resuelveDestinoBajante } from './bajanteTarget.ts';
import type { VistaIso } from './isoView.ts';

/** Calcula los tramos verticales proyectados de las bajantes/montantes visibles de una red (rango Y
 *  en pantalla por columna): si el codo es PASANTE, otra vertical llega desde el lado opuesto y NO
 *  se recorta. Ej: una bajante san (Sanitaria) con descarga en piso visible entra aunque su piso
 *  esté oculto — lo decide esVisible, inyectado por el padre (sin acoplar este módulo al pintor). */
export function calculaSpansVerticales(args: {
  bajantes: IsoBajante[];
  netData: { ramales: IsoRamal[]; bajantes: IsoBajante[] };
  nptMap: Record<number, number>;
  profByNet: Record<string, number>;
  getIsoCoords: (px: number, py: number, nivel: number) => { x: number; y: number };
  getZPix: (zMm: number, nivel?: number) => number;
  proyectaNet: (iso: { x: number; y: number }, zP: number) => { sx: number; sy: number };
  esVisible: (bb: IsoBajante) => boolean;
}): Array<{ sx: number; syMin: number; syMax: number }> {
  const { bajantes, netData, nptMap, profByNet, getIsoCoords, getZPix, proyectaNet, esVisible } =
    args;
  // Tramos verticales proyectados (una pasada): sirven para saber si el codo es PASANTE —
  // otra bajante/montante de la red llega a la unión desde el lado opuesto (piso vecino) y
  // entonces la vertical NO se recorta. Solo tipos con tubo real (bajante/montante).
  const spansVert: Array<{ sx: number; syMin: number; syMax: number }> = [];
  for (const bb of bajantes) {
    if (bb._isCrossFloorGhost || (bb.tipo !== 'bajante' && bb.tipo !== 'montante')) continue;
    if (!esVisible(bb)) continue;
    const { targetZ: tz } = resuelveDestinoBajante(bb, netData, nptMap);
    const { baseZ: bz, cimaZ: cz } = extremosVerticales(
      bb.tipo,
      bb.direccion,
      nptMap[bb.planNivel] || 0,
      tz,
    );
    const profBB = profByNet[bb.net] ?? 0;
    const isoBB = getIsoCoords(bb.x, bb.y, bb.planNivel);
    const pb = proyectaNet(isoBB, getZPix(bz - profBB * 1000, bb.planNivel));
    const pc = proyectaNet(isoBB, getZPix(cz - profBB * 1000, bb.planNivel));
    spansVert.push({ sx: pb.sx, syMin: Math.min(pb.sy, pc.sy), syMax: Math.max(pb.sy, pc.sy) });
  }
  return spansVert;
}

/** Calcula la conexión vertical de una bajante/montante sin pintar nada: extremos proyectados, destino
 *  entre pisos, esquinas de codo agrupadas (con lado) y posición de la marca de dirección. Ej: una
 *  montante ac (Agua Caliente) que SUBE devuelve vBase/vCima ya recortados en la tangencia y
 *  marcX/marcY junto a su esquina, para que el padre solo pinte la vertical, el círculo y los arcos. */
export function calculaConexionVertical(args: {
  b: IsoBajante;
  netData: { ramales: IsoRamal[]; bajantes: IsoBajante[] };
  netId: string;
  nptMap: Record<number, number>;
  profByNet: Record<string, number>;
  vista: VistaIso;
  getIsoCoords: (px: number, py: number, nivel: number) => { x: number; y: number };
  getZPix: (zMm: number, nivel?: number) => number;
  preps: CodoPrep[];
  spansVert: Array<{ sx: number; syMin: number; syMax: number }>;
}) {
  const { b, netData, netId, nptMap, profByNet, vista, getIsoCoords, getZPix, preps, spansVert } =
    args;
  const { rotZ, rotX, scaleZ, zoom, offX, offY, cx, cy } = vista;
  const profB = profByNet[b.net] ?? 0;
  const currentZ = nptMap[b.planNivel] || 0;
  const { targetZ, targetRamal, targetBajante } = resuelveDestinoBajante(b, netData, nptMap);

  const lo = Math.min(currentZ, targetZ);
  // nptMap usa z NEGATIVO para los pisos (P1=-2700, P2=-5400...) y la proyección renderiza
  // un z más negativo MÁS ARRIBA en pantalla. Por eso el stub de una bajante sin destino
  // debe extenderse hacia el z MÁS NEGATIVO (SUBE = hacia arriba) y hacia el menos negativo
  // (BAJA = hacia abajo). Misma corrección de signo que en el z del ramal: profB es
  // negativo para bajo losa, por lo que se resta.
  const { baseZ, cimaZ } = extremosVerticales(b.tipo, b.direccion, currentZ, targetZ);
  const baseZ_pix = getZPix(baseZ - profB * 1000, b.planNivel);
  const cimaZ_pix = getZPix(cimaZ - profB * 1000, b.planNivel);

  let targetPt: number[] | null = null;
  let targetPlanNivel: number | null = null;
  if (targetRamal && targetRamal.pts.length > 0) {
    // Extremo del ramal destino más cercano al (x,y) propio de la bajante — no siempre es
    // pts[0], que podría ser el extremo lejano de un ramal largo y orientar mal el conector.
    // Comparación en coords ISO (cada punto por el origen de SU piso): px crudos de
    // láminas distintas no significan el mismo punto físico cuando las hojas están corridas.
    const bIsoCmp = getIsoCoords(b.x, b.y, b.planNivel);
    const firstIsoCmp = getIsoCoords(
      targetRamal.pts[0][0],
      targetRamal.pts[0][1],
      targetRamal.planNivel,
    );
    const lastPt = targetRamal.pts[targetRamal.pts.length - 1];
    const lastIsoCmp = getIsoCoords(lastPt[0], lastPt[1], targetRamal.planNivel);
    const distToFirst = Math.hypot(firstIsoCmp.x - bIsoCmp.x, firstIsoCmp.y - bIsoCmp.y);
    const distToLast = Math.hypot(lastIsoCmp.x - bIsoCmp.x, lastIsoCmp.y - bIsoCmp.y);
    targetPt = distToFirst <= distToLast ? targetRamal.pts[0] : lastPt;
    targetPlanNivel = targetRamal.planNivel;
  } else if (targetBajante) {
    targetPt = [targetBajante.x, targetBajante.y];
    targetPlanNivel = targetBajante.planNivel;
  }
  // Layout nuevo (regla del usuario): el tramo vertical de una asociación bajante-bajante cae
  // en el (x,y) PROPIO de la bajante superior — en el piso inferior esa posición es
  // exactamente el anillo fantasma (desplazamientos del bajante destino), y de ahí el
  // Ldesvio (dibujado como ramal del piso inferior, misma cota) cubre el desvío hasta la
  // bajante destino real. Antes ambos extremos se forzaban al (x,y) del destino, pisando
  // el dibujo real del desvío.
  const ownIso = getIsoCoords(b.x, b.y, b.planNivel);
  const baseIso = ownIso;
  const cimaIso = ownIso;
  const pBase = project(
    baseIso.x,
    baseIso.y,
    baseZ_pix,
    rotZ,
    rotX,
    scaleZ,
    zoom,
    offX,
    offY,
    cx,
    cy,
  );
  const pCima = project(
    cimaIso.x,
    cimaIso.y,
    cimaZ_pix,
    rotZ,
    rotX,
    scaleZ,
    zoom,
    offX,
    offY,
    cx,
    cy,
  );
  const selKey = `${netId}:${b.planId}:${b.id}`;

  // Círculo + indicador de dirección en el PISO PROPIO de la bajante (currentZ), no en el
  // extremo del destino ni en el del stub: para una bajante SUBE es el extremo inferior del
  // recorrido y para una BAJA el superior, y con ghost/destino en otro piso el símbolo
  // sigue presidiendo su propio piso (el círculo se desliza por la línea del conector hasta
  // la altura de currentZ).
  const floorZ_pix = getZPix(currentZ - profB * 1000, b.planNivel);
  const floorPt = project(
    ownIso.x,
    ownIso.y,
    floorZ_pix,
    rotZ,
    rotX,
    scaleZ,
    zoom,
    offX,
    offY,
    cx,
    cy,
  );
  // Codos del elemento: TODOS los ramales conectados, cada uno con su vértice y su
  // dirección. Se AGRUPAN por punto de unión: un bajante puede tener una esquina en su
  // piso y otra en el de descarga (columna entre pisos) — cada grupo lleva su lado y su
  // recorte. La flecha va junto al grupo más cercano al piso propio del elemento.
  const esquinas: Array<{
    preps: CodoPrep[];
    u: { sx: number; sy: number };
    lado: 'arriba' | 'abajo';
  }> = [];
  for (const g of agrupaCodos(preps, 2)) {
    const u = unionDeGrupo(g);
    // `origenId` (recibe del piso superior) solo manda 'arriba' si hay una vertical
    // DIBUJADA que llega desde arriba; si no, el arco iría flotando y la tubería visible
    // seguiría hacia abajo (el "codo al revés" de la captura del usuario).
    const lado = ladoDelCodo(pBase, pCima, u, !!b.origenId && hayVerticalArriba(u, spansVert));
    esquinas.push({ preps: g, u, lado });
  }
  // Recorte de la vertical en la tangencia: sin él queda el "pico" recto unión→tangencia
  // asomando por dentro de la curva. SOLO si el arco va del lado del propio tramo vertical,
  // la unión cae en un EXTREMO y el tubo MUERE ahí — si otra vertical de la red llega por
  // el otro lado es un tee pasante y la línea principal sigue recta (recortarla dejaría un
  // hueco). Se aplica por esquina: una columna entre pisos puede recortarse en sus DOS
  // extremos (codo en el piso propio y en el de descarga).
  let vBase = pBase;
  let vCima = pCima;
  for (const e of esquinas) {
    if (
      e.lado === ladoDelCodo(pBase, pCima, e.u, false) &&
      unionEnExtremo(e.u, pBase, pCima) &&
      !verticalPasaAlOtroLado(e.lado, e.u, spansVert)
    ) {
      const rec = recortaVerticalAlCodo(vBase, vCima, e.u, CODO_RADIO * zoom, e.lado);
      vBase = rec.base;
      vCima = rec.cima;
    }
  }

  const circR = CODO_CIRC * zoom;
  const isSubeDir = b.direccion ? b.direccion === 'sube' : b.tipo === 'montante';
  const dirY = isSubeDir ? -1 : 1;
  // Con codo, la flecha se despega en DIAGONAL hacia FUERA de la esquina (orig. usuario:
  // desplazada a lo largo del flujo quedaba ENCIMA de la tuberita vertical del tramo que
  // sigue). Se promedian las bisectrices NORMALIZADAS de cada arco: con ramales simétricos
  // sumar las direcciones crudas dejaba la flecha sobre la vertical, dentro del abanico.
  // Sin codo queda en floorPt como siempre.
  let esqMarc: (typeof esquinas)[number] | null = null;
  let dMarc = Infinity;
  for (const e of esquinas) {
    const d = Math.hypot(e.u.sx - floorPt.sx, e.u.sy - floorPt.sy);
    if (d < dMarc) {
      dMarc = d;
      esqMarc = e;
    }
  }
  let marcX = floorPt.sx;
  let marcY = floorPt.sy;
  if (esqMarc) {
    const fd = { x: 0, y: esqMarc.lado === 'arriba' ? -1 : 1 };
    let bx = 0;
    let by = 0;
    for (const p of esqMarc.preps) {
      if (Math.abs(p.dir.x * fd.x + p.dir.y * fd.y) > 0.9) continue; // sin arco
      const bx1 = fd.x + p.dir.x;
      const by1 = fd.y + p.dir.y;
      const bl1 = Math.hypot(bx1, by1) || 1;
      bx += bx1 / bl1;
      by += by1 / bl1;
    }
    const bl = Math.hypot(bx, by);
    if (bl > 0.01) {
      const dM = (CODO_RADIO + CODO_CIRC + 4) * zoom;
      marcX = esqMarc.u.sx - (bx / bl) * dM;
      marcY = esqMarc.u.sy - (by / bl) * dM;
    }
  }
  return {
    pBase,
    pCima,
    vBase,
    vCima,
    floorPt,
    esquinas,
    targetPt,
    targetPlanNivel,
    targetZ,
    targetBajante,
    lo,
    baseZ_pix,
    cimaZ_pix,
    selKey,
    circR,
    dirY,
    marcX,
    marcY,
    profB,
  };
}
