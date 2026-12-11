/**
 * Formación de la fila de una PIEZA DE TRONCO (M-02, revisión 2026-12-11): aísla el armado
 * de la fila (nombres T/R, textos de extremo, codos de llegada, tee automática por giro y
 * clasificación Tramos/Ramales) de la caminata y del reparto de nudos del pipeline. La
 * conectividad (`p.de`, `p.a`) llega ya resuelta.
 * Ej: pieza que llega a la derivación con altDeriv fija → fila T con desgBajada y codos.
 */
import type { TuberiaRow } from '../../../lib/rci/types.ts';
import type { PiezaTronco, Punto, TramoTronco } from './types.ts';
import type { RawElement } from '../../drawingSyncTypes.ts';
import {
  UMBRAL_GIRO,
  anguloEntre,
  codoEnVertice,
  dirSalidaTronco,
  teesEnVertice,
} from './puras.ts';

export interface DepsFilaTronco {
  letraDeriv: string;
  altDeriv: number | null;
  troncoPos: TramoTronco[];
  textoExtremo: (el: RawElement, esIni: boolean) => string;
  nombrePropioDe: (el: RawElement, esIni: boolean) => string;
  nombreEnPunto: (p: Punto) => string;
  puntoTroncoEn: (pos: number) => Punto | null;
  claveSplitEn: (p: Punto) => string | null;
  clavesUsadas: Set<string>;
  nextAutoClave: () => string;
  registrarClavePorNombre: (nombre: string, clave: string, punto: Punto) => void;
  /** Registra el nodo DEFINIDO cuando el nombre colisiona y la clave pasa a ser automática
   *  (H-19a): el pipeline lo anota en su registro de nodos con def=true y ese nombre. */
  registrarNodoDefinido: (clave: string, nombre: string) => void;
  nombreT: (rotulo: string) => string;
  nombreR: () => string;
  rotuloDeId: (id: string) => string;
}

/**
 * Arma la fila de una pieza del tronco.
 * @param p - Pieza con sus posiciones y contacto.
 * @param d - Dependencias de la extracción (nombres, textos, registro de claves).
 * @returns La fila y si va a Tramos (`true`) o a Ramales (`false`).
 */
export function filaDePiezaTronco(
  p: PiezaTronco,
  d: DepsFilaTronco,
  bajada: number,
): { fila: TuberiaRow; entreDefinidos: boolean } {
  const esLlegada = p.a === d.letraDeriv;
  const planta = p.posFin - p.posIni;
  /* Tee del tramo ENTRANTE al nudo p.a: si su flujo gira y no hay tee dibujada ahí, 1 auto. */
  let tee = p.teeDib;
  if (!esLlegada && p.trazoFin) {
    const pts = p.trazoFin.el.pts || [];
    const dirEnt =
      p.idxFin >= 1
        ? {
            x: pts[p.idxFin][0] - pts[p.idxFin - 1][0],
            y: pts[p.idxFin][1] - pts[p.idxFin - 1][1],
          }
        : { x: pts[0][0] - pts[1][0], y: pts[0][1] - pts[1][1] };
    const dirSal = dirSalidaTronco(d.troncoPos, p.posFin);
    if (
      dirSal &&
      anguloEntre(dirEnt.x, dirEnt.y, dirSal.x, dirSal.y) > UMBRAL_GIRO &&
      teesEnVertice(p.trazoFin.acc, p.idxFin) === 0
    ) {
      tee += 1;
    }
  }
  /* Inicio/Fin = texto definido por el usuario en los extremos del tronco (remoto y
   * derivación); los límites interiores son nudos sin texto definido → ''. */
  const iniDibujo =
    p.posIni <= 1e-9 && d.troncoPos[0]
      ? d.textoExtremo(d.troncoPos[0].t.el, d.troncoPos[0].remotoEsA)
      : '';
  const finDibujo = (() => {
    if (!esLlegada || !p.trazoFin) return '';
    const nPts = p.trazoFin.el.pts?.length || 0;
    if (p.idxFin === 0) return d.textoExtremo(p.trazoFin.el, true);
    if (p.idxFin >= nPts - 1) return d.textoExtremo(p.trazoFin.el, false);
    return '';
  })();
  /* Tramos del piso = SOLO piezas ENTRE DOS NUDOS definidos (de y a con clave del
   * registro). Una pieza con un extremo libre NO es tramo: va a Ramales como fila R.
   * EXCEPCIÓN: el nombre propio digitado en el extremo remoto ES su clave. */
  const puntoRemoto = !p.de && p.posIni <= 1e-9 ? d.puntoTroncoEn(p.posIni) : null;
  const nombreRemoto =
    (!p.de && p.posIni <= 1e-9 && d.troncoPos[0]
      ? d.nombrePropioDe(d.troncoPos[0].t.el, d.troncoPos[0].remotoEsA)
      : '') || (puntoRemoto ? d.nombreEnPunto(puntoRemoto) : '');
  const splitRemoto = puntoRemoto ? d.claveSplitEn(puntoRemoto) : null;
  /* H-19a: si el nombre digitado ya es clave de OTRO punto, no se descarta en silencio
   * (la pieza degradaba a fila R dib=0): recibe una clave automática, queda registrada
   * en clavesUsadas y clavePorNombre, y el pipeline anota el nodo definido. */
  let deClave = p.de || splitRemoto || '';
  const colisionRemoto = !deClave && !!nombreRemoto && d.clavesUsadas.has(nombreRemoto);
  if (!deClave && nombreRemoto) deClave = colisionRemoto ? d.nextAutoClave() : nombreRemoto;
  if (deClave) d.clavesUsadas.add(deClave);
  if (deClave && nombreRemoto) {
    if (colisionRemoto) d.registrarNodoDefinido(deClave, nombreRemoto);
    const puntoNombre = puntoRemoto ?? d.puntoTroncoEn(0);
    if (puntoNombre) d.registrarClavePorNombre(nombreRemoto, deClave, puntoNombre);
  }
  const entreDefinidos = !!(deClave && p.a);
  const fila: TuberiaRow = {
    nombre: entreDefinidos
      ? d.nombreT(d.rotuloDeId(String(p.id).replace(/#\d+$/, '')))
      : d.nombreR(),
    de: deClave,
    a: p.a,
    iniDibujo,
    finDibujo,
    mat: p.trazoFin?.mat || '',
    dn: p.trazoFin?.dn || 'auto',
    L: planta + bajada,
    c45: p.c45,
    c90:
      p.c90 +
      (esLlegada && d.altDeriv !== null && p.trazoFin
        ? codoEnVertice(p.trazoFin.acc, p.idxFin)
          ? 1
          : 2
        : 0),
    tee,
    mar: '',
    comp: '',
    ret: '',
    esp: '',
    leqOtros: '',
    id: p.id,
    desgPlanta: planta,
  };
  if (esLlegada) fila.desgBajada = bajada;
  if (!entreDefinidos) {
    fila.Lr = fila.L;
    fila.con = String(fila.a || fila.de || '');
    fila.dib = 0;
    fila.fluDib = 0;
    delete fila.de;
    delete fila.a;
  }
  return { fila, entreDefinidos };
}
