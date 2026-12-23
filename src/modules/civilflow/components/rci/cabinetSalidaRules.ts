/** Reglas puras de las salidas de manguera de la ruta de gabinetes RCI (Red Contra Incendio):
 *  qué pisos están sin decidir, qué salida propone la clase y cómo se aplica sin tocar las
 *  elegidas. Ej: P3 '' y P2 'Ninguna' en Clase III → propuesta '2½" + 1½"', solo P3 se completa. */
import { salidaPropuestaPorClase } from '../../lib/rci/hydraulics.ts';
import type { PisoRow, RciState } from '../../lib/rci/types.ts';

/** Filas de piso con la salida aún sin decidir (texto vacío). Ej: salida '' → sin decidir;
 *  'Ninguna' no se toca. */
export const filasSinDecidir = (pisos: readonly PisoRow[] | undefined): PisoRow[] =>
  (pisos || []).filter((r) => String(r.salida ?? '').trim() === '');

/** Salida que propone la clase de montantes (NFPA 14) si el edificio ya tiene montantes, gabinetes
 *  o secciones de montante. Ej: Clase III con montantes → '2½" + 1½"'; sin nada → 'Ninguna'. */
export const propuestaSalidaCabinet = (estado: RciState): string =>
  salidaPropuestaPorClase(
    estado.sp.clase,
    (estado.montantes?.length || 0) > 0 ||
      (estado.gabinetes?.length || 0) > 0 ||
      (estado.seccionesMontante?.length || 0) > 0,
  );

/** ¿Hay al menos un piso con salida de manguera activa (distinta de 'Ninguna')?
 *  Ej: P3 '2½"' → true; todos 'Ninguna' o vacíos → false. */
export const haySalidaManguera = (estado: RciState): boolean =>
  (estado.pisos?.rows || []).some((r) => r.salida && r.salida !== 'Ninguna');

/** Estado con la salida propuesta aplicada SOLO a los pisos sin decidir; nunca toca una salida
 *  elegida ni 'Ninguna'. Ej: P3 '' y P2 'Ninguna' → P3 '2½" + 1½"', P2 sigue 'Ninguna'. */
export const conSalidasCompletadas = (estado: RciState, propuesta: string): RciState => ({
  ...estado,
  pisos: {
    ...estado.pisos,
    rows: estado.pisos.rows.map((r) =>
      String(r.salida ?? '').trim() === '' ? { ...r, salida: propuesta } : r,
    ),
  },
});
