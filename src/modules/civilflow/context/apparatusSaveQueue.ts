/** Cola serializada de guardado de la copia de aparatos por proyecto: un solo envío en vuelo y revisión/lista leídas al enviar.
 *  Ej: dos ediciones seguidas → el 2º guardado espera al 1º y hereda su revisión confirmada. */
import { guardaConReintento } from '../../../utils/saveToCloud.ts';
import { devError } from '../../../utils/devError.ts';
import type { ApsItem } from './ApparatusContext.tsx';

/** Dependencias de la cola de guardado de aparatos (APS, Aparatos del Proyecto) por proyecto: de dónde leer revisión y lista al enviar, dónde dejar la revisión nueva y cómo persistir. */
export interface DependenciasColaGuardadoAparatos {
  /** Revisión vigente de la copia en BD (Base de Datos): `undefined` = carga pendiente o fallida, `null` = ausencia confirmada, string = copia existente. */
  leerRevision: () => string | null | undefined;
  /** Deja la revisión que respondió el servidor; nunca se llama si el guardado no respondió. */
  escribirRevision: (revision: string | null) => void;
  /** Última lista renderizada de aparatos: se lee AL ENVIAR, no al programar el guardado. */
  leerLista: () => ApsItem[];
  /** Persiste la copia completa del proyecto y devuelve su revisión nueva (`null` = sin filas). */
  guardar: (proyectoId: string, aps: ApsItem[], revision: string | null) => Promise<string | null>;
}

/** Cola serializada de guardado de aparatos: un solo envío en vuelo; cada encolado espera al anterior. */
export interface ColaGuardadoAparatos {
  encolar: (proyectoId: string) => Promise<void>;
}

/** Crea la cola serializada de guardado de la copia de aparatos de un proyecto: encadena promesas y lee revisión y lista AL ENVIAR (así un envío en vuelo no deja obsoleta a la siguiente edición); la revisión solo se actualiza si el servidor respondió.
 *  Ej: dos ediciones seguidas → el 2º envío espera al 1º y sale con la revisión que el 1º confirmó ('r2') y la lista más reciente. */
export function crearColaGuardadoAparatos(
  deps: DependenciasColaGuardadoAparatos,
): ColaGuardadoAparatos {
  let cola: Promise<void> = Promise.resolve();
  return {
    encolar(proyectoId: string): Promise<void> {
      cola = cola
        .then(async () => {
          const revision = deps.leerRevision();
          if (revision === undefined) return;
          const aGuardar = deps.leerLista();
          let nueva: string | null | undefined;
          await guardaConReintento('aparatos-proyecto', async () => {
            // Con la revisión EDITADA: si otro cliente guardó después → conflicto explícito
            // (el local se conserva; guardaConReintento avisa). Primera vez: null = LWW.
            nueva = await deps.guardar(proyectoId, aGuardar, revision);
          });
          // Solo un guardado que respondió actualiza la revisión (null incluido = sin filas).
          if (nueva !== undefined) deps.escribirRevision(nueva);
        })
        .catch((e) => {
          devError('ApparatusContext save (por proyecto):', e);
        });
      return cola;
    },
  };
}
