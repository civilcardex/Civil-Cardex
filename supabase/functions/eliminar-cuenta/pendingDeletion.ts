// pendingDeletion.ts — fila durable app_eliminacion_pendientes de eliminar-cuenta.
// Cada retiro queda respaldado por una fila que los reintentos REUTILIZAN y reconcilian;
// toda escritura de seguimiento es compare-and-set por actualizada_en para no pisarse entre
// requests concurrentes. Si Auth falla, la fila queda en 'auth_pendiente' y el reintento retoma.

import type { clienteAdmin } from '../_shared/payment_utils.ts';
import { BUCKET_PDFS, esUsuarioNoEncontrado } from './storageCleanup.ts';

/** Tabla del operador (service_role) donde queda constancia de la limpieza pendiente. */
export const TABLA_PENDIENTES = 'app_eliminacion_pendientes';
/** Intentos del borrado de Auth: un fallo transitorio (red, BD) no debe dejar el trabajo a medias. */
const INTENTOS_AUTH = 3;

/** Estados abiertos de la fila durable: si está en uno de ellos, la eliminación está en curso y el reintento la retoma/fusiona (migración 20261222000001).
 *  Ej: 'auth_pendiente' = PDFs ya retirados, falta el borrado de Auth. */
export const ESTADOS_ABIERTOS = ['pendiente', 'en_curso', 'auth_pendiente'];

/** Fila mínima de app_eliminacion_pendientes que usa la reconciliación. */
export type FilaPendiente = {
  id: number;
  rutas: string[] | null;
  intentos: number | null;
  estado?: string | null;
  actualizada_en?: string | null;
};

/** Fusiona las filas pendientes del usuario en UNA sola (la más antigua): une sus rutas sin repetir, suma un intento y descarta las duplicadas. Devuelve la fila activa o null si no había ninguna. LANZA si la lectura/actualización de la fila activa falla: sin constancia durable no se retira nada.
 *  Toda escritura es compare-and-set por `actualizada_en` (como anotarPendiente): dos requests concurrentes no se pisan el seguimiento.
 *  Ej: filas [7: a,b] y [9: c] → fila 7 con [a,b,c], fila 9 'descartada'. */
export async function reconciliarPendientes(
  admin: ReturnType<typeof clienteAdmin>,
  usuarioId: string,
): Promise<{ id: number; rutas: string[] } | null> {
  for (let intento = 0; intento < 3; intento++) {
    const { data, error } = await admin
      .from(TABLA_PENDIENTES)
      .select('id, rutas, intentos, estado, actualizada_en')
      .eq('usuario_id', usuarioId)
      .eq('bucket', BUCKET_PDFS)
      .in('estado', ESTADOS_ABIERTOS)
      .order('id', { ascending: true });
    if (error) throw new Error(error.message);
    const filas = (data ?? []) as FilaPendiente[];
    if (filas.length === 0) return null;
    const activa = filas[0];
    const rutas = [...new Set(filas.flatMap((fila) => fila.rutas ?? []))];
    const ahora = new Date().toISOString();
    // CAS: si otra request anotó/fusionó en medio, no se pisa su rastro; se relee y fusiona.
    const { data: actualizadas, error: errActiva } = await admin
      .from(TABLA_PENDIENTES)
      .update({ rutas, intentos: (activa.intentos ?? 0) + 1, actualizada_en: ahora })
      .eq('id', activa.id)
      .eq('actualizada_en', activa.actualizada_en)
      .in('estado', ESTADOS_ABIERTOS)
      .select('id');
    if (errActiva) throw new Error(errActiva.message);
    if (!actualizadas || actualizadas.length === 0) continue;
    for (const duplicada of filas.slice(1)) {
      const { error: errDuplicada } = await admin
        .from(TABLA_PENDIENTES)
        .update({
          estado: 'descartada',
          rutas: [],
          detalle: `fusionada en la fila ${activa.id}`,
          actualizada_en: ahora,
        })
        .eq('id', duplicada.id)
        .eq('actualizada_en', duplicada.actualizada_en)
        .in('estado', ESTADOS_ABIERTOS);
      if (errDuplicada) {
        console.error(
          'eliminar-cuenta: no se pudo descartar la fila duplicada:',
          errDuplicada.message,
        );
      }
    }
    return { id: activa.id, rutas };
  }
  throw new Error('reconciliacion_concurrente');
}

/** Anota en app_eliminacion_pendientes (tabla del operador, service_role) las rutas por retirar y devuelve el id de la fila para ir anotando el avance; null si no se pudo registrar (quien llama ABORTA sin retirar nada: sin constancia durable no hay borrado).
 *  Ej: 3 PDFs listados → fila pendiente id 7 con esas rutas. */
export async function registrarPendiente(
  admin: ReturnType<typeof clienteAdmin>,
  usuarioId: string,
  rutas: string[],
  detalle: string,
): Promise<number | null> {
  const { data, error } = await admin
    .from(TABLA_PENDIENTES)
    .insert({
      usuario_id: usuarioId,
      bucket: BUCKET_PDFS,
      rutas,
      estado: 'en_curso',
      detalle: detalle.slice(0, 500),
    })
    .select('id')
    .single();
  if (error) {
    console.error(
      'eliminar-cuenta: FALLÓ el registro de limpieza pendiente (operador: revisar a mano):',
      error.message,
    );
    return null;
  }
  return (data as { id: number }).id;
}

/** Lee la fila durable por id para operar con compare-and-set (CAS, guardar si llega al valor leído).
 *  Ej: id 7 → { id: 7, rutas: ['u/1.pdf'], estado: 'en_curso', actualizada_en: '...' }; error → null. */
export async function leerFilaPendiente(
  admin: ReturnType<typeof clienteAdmin>,
  pendienteId: number,
): Promise<FilaPendiente | null> {
  const { data, error } = await admin
    .from(TABLA_PENDIENTES)
    .select('id, rutas, estado, actualizada_en')
    .eq('id', pendienteId);
  if (error) {
    console.error('eliminar-cuenta: FALLÓ la lectura del pendiente:', error.message);
    return null;
  }
  return ((data ?? [])[0] as FilaPendiente | undefined) ?? null;
}

/** Deja en la fila durable las rutas que siguen pendientes, FUSIONANDO con lo que haya en la fila (nunca pisa lo que otro request concurrente sumó: H-12).
 *  Compara y escribe (CAS, por `actualizada_en`): si otra request anotó en medio, la escritura no pisa y se reintenta sobre lo de ella.
 *  `rutasRetiradas` dice qué rutas YA salieron de Storage: esas sí se restan; las demás se conservan. Nunca lanza.
 *  Ej: la fila tiene [a] y otro request suma [b]; esta anota restantes [c] → queda [a,c] (b no se pierde). */
export async function anotarPendiente(
  admin: ReturnType<typeof clienteAdmin>,
  pendienteId: number,
  rutasRestantes: string[],
  detalle: string,
  rutasRetiradas: string[] = [],
): Promise<void> {
  const retiradas = new Set(rutasRetiradas);
  for (let intento = 0; intento < 3; intento++) {
    const fila = await leerFilaPendiente(admin, pendienteId);
    if (!fila) return;
    // Fila ya cerrada/descartada por otro request: no resucitarla.
    if (!ESTADOS_ABIERTOS.includes(fila.estado ?? '')) return;
    const fusion = [
      ...new Set([...(fila.rutas ?? []).filter((ruta) => !retiradas.has(ruta)), ...rutasRestantes]),
    ];
    const { data, error } = await admin
      .from(TABLA_PENDIENTES)
      .update({
        rutas: fusion,
        detalle: detalle.slice(0, 500),
        actualizada_en: new Date().toISOString(),
      })
      .eq('id', pendienteId)
      .eq('actualizada_en', fila.actualizada_en)
      .select('id');
    if (error) {
      console.error('eliminar-cuenta: FALLÓ la actualización del pendiente:', error.message);
      return;
    }
    if (data && data.length > 0) return;
    // Otro request anotó en medio (CAS fallido): se reintenta fusionando sobre lo suyo.
  }
  console.error(
    'eliminar-cuenta: FALLÓ la actualización del pendiente tras 3 intentos (concurrencia):',
    `id ${pendienteId}`,
  );
}

/** Marca la fila durable como completada SOLO si sigue abierta y no quedan rutas (con compare-and-set: si otro request sumó rutas en medio, no se cierra). Nunca lanza.
 *  Ej: otro request sumó un PDF tras tu retiro → la fila queda abierta y el reintento la retoma. */
export async function cerrarPendiente(
  admin: ReturnType<typeof clienteAdmin>,
  pendienteId: number,
): Promise<void> {
  for (let intento = 0; intento < 3; intento++) {
    const fila = await leerFilaPendiente(admin, pendienteId);
    if (!fila) return;
    if (!ESTADOS_ABIERTOS.includes(fila.estado ?? '')) return;
    if ((fila.rutas ?? []).length > 0) return;
    const ahora = new Date().toISOString();
    const { data, error } = await admin
      .from(TABLA_PENDIENTES)
      .update({ estado: 'completada', rutas: [], resuelta_en: ahora, actualizada_en: ahora })
      .eq('id', pendienteId)
      .eq('actualizada_en', fila.actualizada_en)
      .in('estado', ESTADOS_ABIERTOS)
      .select('id');
    if (error) {
      console.error('eliminar-cuenta: FALLÓ el cierre del pendiente:', error.message);
      return;
    }
    if (data && data.length > 0) return;
    // Otro request tocó la fila entre la lectura y el cierre: se re-lee antes de cerrar.
  }
  console.error('eliminar-cuenta: FALLÓ el cierre del pendiente tras 3 intentos (concurrencia)');
}

/** Sobresmarca la fila durable como 'auth_pendiente': Storage ya retirado, pendiente solo el borrado de Auth. Al siguiente intento la reanudación es automática (reconciliar la recoge por su estado). No toca `rutas` (fusión monotónica). Nunca lanza.
 *  Ej: deleteUser falló tras retirar → 'auth_pendiente'; el reintento entra, retira [] y reintenta Auth. */
export async function marcarAuthPendiente(
  admin: ReturnType<typeof clienteAdmin>,
  pendienteId: number,
  detalle: string,
): Promise<void> {
  const { error } = await admin
    .from(TABLA_PENDIENTES)
    .update({
      estado: 'auth_pendiente',
      detalle: detalle.slice(0, 500),
      actualizada_en: new Date().toISOString(),
    })
    .eq('id', pendienteId)
    .in('estado', ESTADOS_ABIERTOS);
  if (error) {
    console.error('eliminar-cuenta: FALLÓ el marcado de auth pendiente:', error.message);
  }
}

/** Borra la cuenta en Auth con hasta `intentos` intentos y espera creciente. «No encontrado» cuenta como éxito (un intento anterior pudo borrarla y perderse la respuesta). Devuelve null si quedó borrada o el último mensaje de error.
 *  Ej: primer intento con error de red, segundo 404 → null (borrada). */
export async function borrarUsuario(
  admin: ReturnType<typeof clienteAdmin>,
  usuarioId: string,
  intentos = INTENTOS_AUTH,
): Promise<string | null> {
  let ultimo: string | null = null;
  for (let intento = 1; intento <= intentos; intento++) {
    const { error } = await admin.auth.admin.deleteUser(usuarioId);
    if (!error || esUsuarioNoEncontrado(error)) return null;
    ultimo = error.message;
    console.error(`eliminar-cuenta: deleteUser (intento ${intento}/${intentos}):`, error.message);
    if (intento < intentos) await new Promise((r) => setTimeout(r, 250 * intento));
  }
  return ultimo ?? 'error desconocido';
}
