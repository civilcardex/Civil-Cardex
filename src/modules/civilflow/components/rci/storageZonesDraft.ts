/**
 * Validación y aplicación del borrador de zonas de almacenamiento (revisión 2026-12-11):
 * decide si el borrador se puede guardar (alturas válidas y ficha completa) y fusiona el
 * borrador sobre el estado RCI sin tocar la UI. Puro y sin React.
 * Ej: zona con arrume 5 y techo 3 → mensaje de alturas inválidas, nada se guarda.
 */
import { evaluarZona, pisoDeZona } from '../../lib/rci/storageZones.ts';
import type { PisoRow, RciState, ZonaAlmacenamientoRci } from '../../lib/rci/types.ts';
import { propagarCambioDeBase } from '../../utils/rci/rciTypes.ts';
import type { RciCtx } from './RCIUI.tsx';

export interface ValidacionZonas {
  /** ERROR listo para mostrar (`null` si el borrador se puede guardar). */
  error: string | null;
  /** Arrumes numéricos > 0 del borrador (para el avisos del modal). */
  arrumes: number[];
}

/** Piso de la ficha dentro de las filas (herencia de techo, riesgo). */
export function pisoDeFicha(
  pisos: readonly PisoRow[],
  z: ZonaAlmacenamientoRci,
): PisoRow | undefined {
  return pisos.find((p) => pisoDeZona(p) === z.piso);
}

/**
 * Evalúa el borrador completo: TODOS los campos son obligatorios para guardar, además de
 * las alturas válidas (el arrume debe quedar por debajo del techo).
 * @param borrador - Zonas editadas.
 * @param pisos - Filas de pisos del estado.
 * @returns Mensaje de error o null si se puede guardar, más los arrumes numéricos > 0.
 */
export function validarBorradorZonas(
  borrador: readonly ZonaAlmacenamientoRci[],
  pisos: readonly PisoRow[],
): ValidacionZonas {
  const invalidas = borrador.filter((z) => evaluarZona(z, pisoDeFicha(pisos, z)).alturasInvalidas);
  const incompletas = borrador.filter((z) => evaluarZona(z, pisoDeFicha(pisos, z)).faltan);
  const arrumes = borrador
    .map((z) => (z.arrume ? Number(z.arrume) : NaN))
    .filter((v) => Number.isFinite(v) && v > 0);
  if (invalidas.length) {
    return {
      error: `No se puede guardar: ${invalidas
        .map((z) => z.nombre.trim() || 'Zona sin nombre')
        .join(', ')} tiene alturas inválidas (el arrume debe quedar por debajo del techo).`,
      arrumes,
    };
  }
  if (incompletas.length) {
    return {
      error: `No se puede guardar: complete TODOS los campos de ${incompletas
        .map((z) => z.nombre.trim() || 'Zona sin nombre')
        .join(', ')}. La ficha no se guarda hasta que esté completa.`,
      arrumes,
    };
  }
  return { error: null, arrumes };
}

export interface AplicarZonasArgs {
  ctx: Pick<RciCtx, 'editar'>;
  /** Clave del piso que se abre (null en modo reasignar). */
  pisoClave: string | null;
  borrador: readonly ZonaAlmacenamientoRci[];
  eliminadas: ReadonlySet<string>;
}

/**
 * Fusiona el borrador sobre el estado y lo confirma una vez: altas/ediciones por encima de
 * las zonas previas, bajas retiradas y propagación a los niveles tipo.
 * @param args - Contexto, piso, borrador y eliminadas.
 * @returns El borrador confirmado (sin cambios).
 */
export function aplicarBorradorZonas(args: AplicarZonasArgs): void {
  const { ctx, pisoClave, borrador, eliminadas } = args;
  ctx.editar((e) => {
    const i = pisoClave ? e.pisos.rows.findIndex((p) => pisoDeZona(p) === pisoClave) : -1;
    const filas = e.pisos.rows;
    const zonas = e.clas.zonasAlmacenamiento ?? [];
    const omitidas = new Set(filas[i]?.zonasOmitidas);
    for (const z of zonas) {
      if (eliminadas.has(z.id) && z.zonaBaseId) omitidas.add(z.zonaBaseId);
    }
    const siguiente: RciState = {
      ...e,
      pisos:
        i >= 0
          ? {
              ...e.pisos,
              rows: filas.map((p, j) =>
                j === i ? { ...p, zonasInicializadas: true, zonasOmitidas: [...omitidas] } : p,
              ),
            }
          : e.pisos,
      clas: {
        ...e.clas,
        zonasAlmacenamiento: [
          ...zonas.filter((z) => !borrador.some((b) => b.id === z.id) && !eliminadas.has(z.id)),
          ...borrador,
        ],
      },
    };
    return i < 0
      ? filas.reduce<RciState>((actual, _, j) => propagarCambioDeBase(e, actual, j), siguiente)
      : propagarCambioDeBase(e, siguiente, i);
  });
}
