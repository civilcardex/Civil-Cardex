/**
 * Evaluador puro de separaciones de soportes y riostras RCI (Red Contra Incendio), compartido
 * por la página de Soportes, las verificaciones del motor y el cierre del dibujo: cada
 * INTERVALO se mide por el recorrido real y contra el límite de su propia clase/Ø.
 * Ej: 4,40 m en 2″ cumple (4,57) pero 3,90 m en 1″ no (3,66) y ambos se informan.
 */
import { SIS_LIMITES, extremoMaxColgante, separacionMaxColgante } from './supportCriteria';

/** Clase normalizada de un soporte o riostra (una sola para todo el sistema). */
export type ClaseSoporte =
  'gravedad' | 'soporteTransversal' | 'riostraTransversal' | 'riostraLongitudinal' | 'cuatroVias';

/**
 * Clase de soporte a partir del id vigente o de una etiqueta vieja (tolera mayúsculas,
 * espacios, guiones y nombres completos). @returns la clase o null si no es de la familia.
 * Ej: claseSoporte('Riostra sísmica de cuatro vías') = 'cuatroVias'.
 */
export function claseSoporte(codigo: string): ClaseSoporte | null {
  const s = String(codigo || '').toLowerCase();
  if (!s || s.startsWith('rociador')) return null;
  if (!(s.startsWith('riostra') || s.startsWith('colgante') || s.startsWith('soporte')))
    return null;
  if (s.includes('cuatro') || s.includes('4v')) return 'cuatroVias';
  if (s.includes('longitudinal') || s.includes('lon')) return 'riostraLongitudinal';
  if (s.includes('transversal') || s.includes('lat'))
    return s.startsWith('riostra') ? 'riostraTransversal' : 'soporteTransversal';
  return s.startsWith('colgante') ? 'gravedad' : null;
}

/** ¿La clase es una restricción sísmica (no un colgante de gravedad)? */
export const esSismica = (c: ClaseSoporte): boolean => c !== 'gravedad';

/** Un soporte dibujado: ramal, clase, arco (m) sobre la polilínea y Ø/material efectivos. */
export interface SoportePunto {
  ramalId: string;
  clase: ClaseSoporte;
  arco: number;
  dn?: string;
  mat?: string;
}

/** Un rociador dibujado con su arco (m) sobre el ramal, para medir el extremo remoto. */
export interface RocArco {
  ramalId: string;
  arco: number;
}

/** Entrada del evaluador: soportes, longitud real de cada ramal y arcos de rociadores. */
export interface EntradaSoportes {
  soportes: SoportePunto[];
  ramLen?: Record<string, number>;
  rocArcos?: RocArco[];
}

/** Una incidencia medida: qué ramal/clase, cuánto mide, su límite y el exceso. */
export interface IncidenciaSoporte {
  ramal: string;
  clase: ClaseSoporte;
  medida: number;
  limite: number;
  exceso: number;
  ratio: number;
}

/** Resultado por grupo: incumplimientos, intervalos sin dato y cuántos se evaluaron. */
export interface GrupoSoportes {
  incs: IncidenciaSoporte[];
  pend: string[];
  evaluados: number;
}

export interface ReporteSoportes {
  gravedad: GrupoSoportes;
  sismico: GrupoSoportes;
  extremo: GrupoSoportes;
}

/** Límite de separación (m) de una clase; null si no se puede resolver (Ø/material pendientes). */
export function limiteDe(c: ClaseSoporte, dn?: string, mat?: string): number | null {
  switch (c) {
    case 'gravedad':
      return separacionMaxColgante(mat, dn);
    case 'soporteTransversal':
    case 'riostraTransversal':
      return SIS_LIMITES.transversal;
    case 'riostraLongitudinal':
      return SIS_LIMITES.longitudinal;
    case 'cuatroVias':
      return SIS_LIMITES.cuatroVias;
  }
}

/** Distancia máxima (m) al extremo remoto de una clase; null si no tiene criterio. */
export function extremoDe(c: ClaseSoporte, dn?: string, mat?: string): number | null {
  switch (c) {
    case 'gravedad':
      return extremoMaxColgante(mat, dn);
    case 'soporteTransversal':
    case 'riostraTransversal':
      return SIS_LIMITES.extremoTransversal;
    case 'riostraLongitudinal':
      return SIS_LIMITES.extremoLongitudinal;
    case 'cuatroVias':
      return null;
  }
}

/**
 * Evalúa todos los soportes: separación entre consecutivos de la MISMA clase en el mismo ramal
 * (el soporte y la riostra transversal no se agrupan), ausencia de apoyos en un ramal largo y
 * distancia del último al rociador de mayor arco. @returns grupos de gravedad, sísmico y extremo.
 */
export function evaluarSoportes(e: EntradaSoportes): ReporteSoportes {
  const vacio = (): GrupoSoportes => ({ incs: [], pend: [], evaluados: 0 });
  const grav = vacio(),
    sism = vacio(),
    ext = vacio();
  const grupos = new Map<string, SoportePunto[]>();
  for (const s of e.soportes) {
    const k = `${s.ramalId}|${s.clase}`;
    const arr = grupos.get(k) || [];
    arr.push(s);
    grupos.set(k, arr);
  }
  for (const arr of grupos.values()) {
    arr.sort((a, b) => a.arco - b.arco);
    const ramal = arr[0].ramalId;
    const esGrav = arr[0].clase === 'gravedad';
    const ac = esGrav ? grav : sism;
    for (let i = 1; i < arr.length; i++) {
      const la = limiteDe(arr[i - 1].clase, arr[i - 1].dn, arr[i - 1].mat);
      const lb = limiteDe(arr[i].clase, arr[i].dn, arr[i].mat);
      const lim = la !== null && lb !== null ? Math.min(la, lb) : (la ?? lb);
      const gap = arr[i].arco - arr[i - 1].arco;
      if (lim === null) {
        ac.pend.push(`${ramal}: intervalo ${gap.toFixed(2)} m sin Ø/material resoluble`);
        continue;
      }
      ac.evaluados++;
      if (gap > lim + 1e-9)
        ac.incs.push({
          ramal,
          clase: arr[i].clase,
          medida: gap,
          limite: lim,
          exceso: gap - lim,
          ratio: gap / lim,
        });
    }
    /* Ausencia de apoyos: un ramal largo con un único soporte tampoco cumple. */
    const largo = e.ramLen?.[ramal];
    if (arr.length === 1 && largo !== undefined) {
      const lim = limiteDe(arr[0].clase, arr[0].dn, arr[0].mat);
      if (lim === null) ac.pend.push(`${ramal}: sin Ø/material resoluble`);
      else {
        ac.evaluados++;
        if (largo > lim + 1e-9)
          ac.incs.push({
            ramal,
            clase: arr[0].clase,
            medida: largo,
            limite: lim,
            exceso: largo - lim,
            ratio: largo / lim,
          });
      }
    }
    /* Extremo remoto: del último soporte al rociador de mayor arco (independiente del sentido
     * de dibujo). Solo si hay rociadores con arco conocido. */
    const finRoc = Math.max(
      -1,
      ...(e.rocArcos || []).filter((r) => r.ramalId === ramal).map((r) => r.arco),
    );
    const ult = arr[arr.length - 1];
    const limExt = extremoDe(ult.clase, ult.dn, ult.mat);
    if (finRoc >= 0 && limExt !== null) {
      const d = finRoc - ult.arco;
      ext.evaluados++;
      if (d > limExt + 1e-9)
        ext.incs.push({
          ramal,
          clase: ult.clase,
          medida: d,
          limite: limExt,
          exceso: d - limExt,
          ratio: d / limExt,
        });
    }
  }
  return { gravedad: grav, sismico: sism, extremo: ext };
}
