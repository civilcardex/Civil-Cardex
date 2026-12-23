// storageCleanup.ts — listado recursivo y retiro en lotes de los PDFs del usuario en Storage.
// Supabase no deja borrar una cuenta dueña de objetos en Storage, así que el retiro ocurre ANTES
// de deleteUser y se hace en lotes de ≤ LOTE_RETIRO (límite de 1000 objetos por request, H-10).

import type { clienteAdmin } from '../_shared/payment_utils.ts';
import { anotarPendiente } from './pendingDeletion.ts';

/** Bucket donde la app guarda los planos en PDF (ruta {userId}/{proyectoId}/{planId}.pdf). */
export const BUCKET_PDFS = 'plan_pdfs';
/** Objetos máximos por request de retiro: Supabase Storage rechaza `remove` con más de 1000 (H-10). */
export const LOTE_RETIRO = 1000;

/** Dice si un error de la API de Auth es «esa cuenta ya no existe» (404): el estado final buscado al reintentar un borrado ya hecho.
 *  Ej: { status: 404, message: 'User not found' } → true; { status: 500, message: 'boom' } → false. */
export function esUsuarioNoEncontrado(err: { status?: number; message?: string } | null): boolean {
  if (!err) return false;
  if (err.status === 404) return true;
  return /user not found|not found/i.test(err.message ?? '');
}

/** Recorre un prefijo del bucket y junta las rutas de TODOS los archivos que hay debajo (las carpetas en Storage son prefijos virtuales: un list() devuelve carpetas y archivos mezclados, y cada carpeta se baja un nivel más).
 *  Ej: prefijo 'uid-1' con 'uid-1/proy/501.pdf' → ['uid-1/proy/501.pdf'].
 *  Ante un error de listado LANZA: quien llama debe abortar sin mutar nada
 *  (nada de degradar en silencio a «lo que se alcanzó a juntar»). */
export async function recogerRutasArchivos(
  admin: ReturnType<typeof clienteAdmin>,
  bucket: string,
  prefijoRaiz: string,
): Promise<string[]> {
  const rutas: string[] = [];
  const pendientes: string[] = [prefijoRaiz];
  while (pendientes.length > 0) {
    const actual = pendientes.pop() as string;
    let offset = 0;
    // list() pagina de 1000 en 1000: sin esto, una cuenta con >1000 planos dejaría PDFs huérfanos.
    for (;;) {
      const { data, error } = await admin.storage
        .from(bucket)
        .list(actual, { limit: 1000, offset });
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) break;
      for (const entrada of data) {
        const ruta = `${actual}/${entrada.name}`;
        // En Storage, una "carpeta" llega con id null; un archivo trae su id.
        if (entrada.id === null) pendientes.push(ruta);
        else rutas.push(ruta);
      }
      if (data.length < 1000) break;
      offset += data.length;
    }
  }
  return rutas;
}

/** Retira los PDFs en lotes de ≤ LOTE_RETIRO (Supabase Storage rechaza requests con más de 1000 objetos, H-10) y tras cada lote deja anotado SOLO lo pendiente. Devuelve null si retiró todo o el mensaje del fallo (lo no retirado ya quedó anotado).
 *  Ej: 2500 rutas → 3 lotes (1000/1000/500); si el lote 2 falla, el pendiente queda con 1500. */
export async function retirarPdfs(
  admin: ReturnType<typeof clienteAdmin>,
  rutas: string[],
  pendienteId: number | null,
): Promise<string | null> {
  for (let i = 0; i < rutas.length; i += LOTE_RETIRO) {
    const lote = rutas.slice(i, i + LOTE_RETIRO);
    let fallo: string | null = null;
    try {
      const { error } = await admin.storage.from(BUCKET_PDFS).remove(lote);
      if (error) fallo = error.message;
    } catch (e) {
      fallo = e instanceof Error ? e.message : 'error desconocido';
    }
    const restantes = fallo ? rutas.slice(i) : rutas.slice(i + lote.length);
    if (pendienteId !== null) {
      await anotarPendiente(
        admin,
        pendienteId,
        restantes,
        fallo ? `retiro falló: ${fallo}` : 'retiro en curso',
        rutas.slice(0, fallo ? i : i + lote.length),
      );
    }
    if (fallo) return fallo;
  }
  return null;
}
