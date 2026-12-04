/** Borrador efímero en localStorage con vencimiento y validación estricta al leer: lo que el
 *  visitante eligió antes de autenticarse (o una orden viva) se restaura al volver, y un
 *  borrador corrupto nunca siembra datos inventados. Ej: el pedido de /pricing vence a 24 h. */
import { devError } from '../../utils/devError.ts';

/** Crea el trío guardar/leer/borrar para un borrador T. `interpretar` valida el objeto crudo
 *  (null = inválido: se borra). El vencimiento se mide contra `guardadoEn`. */
export function crearBorradorStore<T extends { guardadoEn: number }>(config: {
  clave: string;
  vidaMs: number;
  /** Prefijo del log de errores (el nombre de la operación que guarda). */
  etiqueta: string;
  interpretar: (crudo: Record<string, unknown>) => T | null;
}) {
  const { clave, vidaMs, etiqueta, interpretar } = config;
  const borrar = (): void => {
    try {
      localStorage.removeItem(clave);
    } catch {
      /* storage bloqueado: nada que borrar */
    }
  };
  return {
    /** Guarda pisando el anterior; false si localStorage está bloqueado. */
    guardar(cuerpo: Omit<T, 'guardadoEn'>): boolean {
      try {
        localStorage.setItem(clave, JSON.stringify({ ...cuerpo, guardadoEn: Date.now() } as T));
        return true;
      } catch (e) {
        devError(etiqueta + ':', e);
        return false;
      }
    },
    /** Lee el borrador vigente y validado; expirado o corrupto se borra y devuelve null. */
    leer(ahora: number = Date.now()): T | null {
      let crudo: string | null = null;
      try {
        crudo = localStorage.getItem(clave);
      } catch {
        return null; // storage bloqueado: como si no hubiera borrador
      }
      if (!crudo) return null;
      let dato: unknown;
      try {
        dato = JSON.parse(crudo);
      } catch {
        borrar();
        return null;
      }
      if (!dato || typeof dato !== 'object' || Array.isArray(dato)) {
        borrar();
        return null;
      }
      const valor = interpretar(dato as Record<string, unknown>);
      if (!valor || !Number.isFinite(valor.guardadoEn)) {
        borrar();
        return null;
      }
      if (ahora - valor.guardadoEn > vidaMs) {
        borrar();
        return null;
      }
      return valor;
    },
    borrar,
  };
}
