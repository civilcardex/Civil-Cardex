import { diamPulgFromLabel } from '../../utils/diamInchesFromLabel.ts';
import { distToPolyline } from '../../lib/shared/geometry';

export type RevisarRamalInput = {
  net?: string;
  id?: string;
  label?: string;
  tipo?: string;
  uc?: number;
  aparatoInicio?: string;
  aparatoFin?: string;
  accesorioInicio?: string;
  accesorioFin?: string;
  fixtures?: Record<string, number>;
  pts?: number[][];
  ini?: string;
  _tribReversed?: boolean;
  mergesFrom?: unknown;
};

/** Ramales con lo mínimo para revisar diámetros: id/rótulo y diámetro (un canal exento no cuenta como pendiente). Ej: {id:'RS1', diametro:'4'} entra a revisión; un LD_ se excluye. */
export type DiamRamales = Array<{
  id?: string;
  label?: string;
  diametro?: string;
  esCanalId?: string | null;
}>;
/** Bajantes y montantes con dNominal y receptores, para detectar diámetro faltante o inferior al del ramal conectado. Ej: {id:'B1', tipo:'bajante', dNominal:'2', recibeDeIds:['RS1']}. */
export type DiamBajantes = Array<{
  id?: string;
  code?: string;
  tipo?: string;
  net?: string;
  dNominal?: string;
  recibeDeIds?: string[];
}>;

/** Revisión de diámetros de un conjunto de trazos: elementos sin diámetro y bajantes/montantes con diámetro inferior al del ramal conectado, para bloquear el cierre con el dibujo incompleto. Ej: bajante B1 con dNominal '2' que recibe a RS1 con diametro '4' → inferior ['B1 (RS1 4)']. */
export function revisarDiametros(ramales: DiamRamales, bajantes: DiamBajantes) {
  const sinDiam = [
    ...ramales
      .filter((r) => !r.diametro && !r.id?.startsWith('LD_') && !r.esCanalId)
      .map((r) => r.label || r.id || ''),
    ...bajantes
      /* El montante RCI no lleva Ø en el dibujo (vive en Entradas → Montantes, ped.
       * usuario 2026-12-10): sin dNominal no es un diámetro pendiente. */
      .filter(
        (b) =>
          (b.tipo === 'bajante' || b.tipo === 'montante') &&
          !b.dNominal &&
          !(b.net === 'rci' && b.tipo === 'montante'),
      )
      .map((b) => b.code || b.id || ''),
  ].filter(Boolean);
  const inferior: string[] = [];
  for (const b of bajantes) {
    if (b.tipo !== 'bajante' && b.tipo !== 'montante') continue;
    if (!b.dNominal) continue;
    const bIn = diamPulgFromLabel(String(b.dNominal).replace(/-/g, ' '));
    if (bIn <= 0) continue;
    for (const rid of b.recibeDeIds || []) {
      const ram = ramales.find((r) => r.id === rid);
      if (!ram || !ram.diametro) continue;
      const ramIn = diamPulgFromLabel(String(ram.diametro).replace(/-/g, ' '));
      if (ramIn > 0 && ramIn > bIn) {
        inferior.push(`${b.code || b.id} (${ram.label || ram.id} ${ram.diametro})`);
        break;
      }
    }
  }
  return { sinDiam, inferior };
}

/** Tramo sin carga propia pendiente de resolver si recibe de otro con UD (Unidades de Desague). Ej: RS2 sin UD propia sigue pendiente si ningún tramo con carga toca su cuerpo. */
export interface TramoPendiente {
  label: string;
  r: RevisarRamalInput;
  planFor: number | string | null;
}

/** Tramo CON carga propia (o ya cubierto) que puede alimentar a un pendiente con UD (Unidades de Desague). Ej: T con aparatos entra como cargado y cubre al RS1 que lo recibe. */
export interface TramoConCarga {
  r: RevisarRamalInput;
  planFor: number | string | null;
}

// Alineado con las tablas: un tramo sin carga PROPIA pero que RECIBE la descarga de otro
// tramo CON UD no produce fila vacía (su UD llega por el grafo) — no se avisa. Sin esto,
// receptores con UD visible agregada disparaban el aviso (orig. usuario). Dos refinamientos
// del mismo reporte ("tramos con UD autosumada por flujo salían en la alerta"):
// (1) la recepción se detecta por CUALQUIER extremo del alimentador — un ramal dibujado
//     "al revés" descarga por pts[0] y el chequeo direccional (dest = último punto) nunca
//     lo veía;
// (2) cierre TRANSITIVO hasta punto fijo — en la cadena T(con aparatos)→RS1→RS2, RS1
//     recibe de T y RS2 recibe de RS1; el pase único dejaba a RS2 marcado.
/** Resuelve los receptores cubiertos de forma transitiva hasta punto fijo: un tramo sin carga propia que recibe la descarga de uno con UD (Unidades de Desague) queda cubierto y alimenta a los suyos en la próxima pasada.
 *  Ej: cadena T (con aparatos) → RS1 → RS2 sin UD propia: RS1 y RS2 quedan cubiertos y el resultado es []. */
export function resolverReceptoresCubiertos(
  pendientes: TramoPendiente[],
  cargados: TramoConCarga[],
): TramoPendiente[] {
  const receptos = [...pendientes];
  const cargadosLocal = [...cargados];
  const extremoToca = (o: RevisarRamalInput, rPts: number[][]): boolean => {
    const oPts = o.pts;
    if (!oPts || oPts.length < 2) return false;
    return distToPolyline(oPts[0], rPts) < 2.0 || distToPolyline(oPts[oPts.length - 1], rPts) < 2.0;
  };
  let propagado = true;
  while (propagado) {
    propagado = false;
    for (let i = receptos.length - 1; i >= 0; i--) {
      const { r, planFor } = receptos[i];
      const rPts = r.pts;
      if (!rPts || rPts.length < 2) continue;
      const alimentado = cargadosLocal.some(
        ({ r: o }) => o.net === r.net && o.id !== r.id && extremoToca(o, rPts),
      );
      if (alimentado) {
        // El receptor queda cubierto y a su vez alimenta a los suyos en la próxima pasada.
        cargadosLocal.push({ r, planFor });
        receptos.splice(i, 1);
        propagado = true;
      }
    }
  }
  return receptos;
}
