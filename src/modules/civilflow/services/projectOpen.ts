import { loadProyectoDataConError, type ProyectoDataRow } from './projectDataService.ts';

/** Estado de la lectura de apertura. Distingue un proyecto LEGÍTIMAMENTE VACÍO (recién
 *  creado: nada que restaurar) de una carga CON DATOS y de un FALLO — con un `null` a secas
 *  el workarea abría vacío y el usuario redibujaba encima de un proyecto que sí tenía datos. */
export type LecturaProyecto =
  | { estado: 'vacio'; data: null; error: null }
  | { estado: 'datos'; data: ProyectoDataRow; error: null }
  | { estado: 'error'; data: null; error: string };

/** Una lectura por proyecto por apertura: la comparten el área de trabajo, los planos y las
 *  redes. Antes cada consumidor pedía `get_proyecto_data` por su cuenta (y el nombre sumaba
 *  otra consulta). El fallo NO se cachea: un reintento debe volver a intentar. */
const leidas = new Map<string, LecturaProyecto>();

/** Promesas de lectura EN VUELO por proyecto, etiquetadas con la generación en la que
 *  arrancaron. Así dos consumidores simultáneos comparten una sola consulta a BD y una
 *  respuesta tardía de una generación invalidada nunca repuebla la caché. */
const enVuelo = new Map<string, { promesa: Promise<LecturaProyecto>; generacion: number }>();
let generacion = 0;

/** Tira la lectura cacheada y avanza la generación. Sin argumentos borra todas (logout,
 *  borrado de proyecto, cambio de cuenta); con un id conserva ESE proyecto, que es el que
 *  se está abriendo. */
export function invalidarLecturaProyecto(conservar?: string | number): void {
  generacion += 1;
  if (conservar === undefined) {
    leidas.clear();
    enVuelo.clear();
    return;
  }
  const clave = String(conservar);
  for (const k of [...leidas.keys()]) if (k !== clave) leidas.delete(k);
  for (const k of [...enVuelo.keys()]) if (k !== clave) enVuelo.delete(k);
}

/** Lee el proyecto una sola vez por apertura, compartiendo también lecturas EN VUELO; si la caché se invalidó en curso, la respuesta tardía no se guarda y el siguiente consumidor arranca una lectura fresca (una sola re-lectura, sin bucle).
 *  @param proyectoId id del proyecto activo. Ej: dos consumidores simultáneos → una sola consulta a BD. */
export async function leerProyectoUnaVez(proyectoId: string | number): Promise<LecturaProyecto> {
  const clave = String(proyectoId);
  const previa = leidas.get(clave);
  if (previa) return previa;

  const existente = enVuelo.get(clave);
  if (existente && existente.generacion === generacion) {
    return existente.promesa;
  }

  const genInicio = generacion;
  const promesa: Promise<LecturaProyecto> = loadProyectoDataConError(clave)
    .then(({ data, error }): LecturaProyecto => {
      const lectura: LecturaProyecto = error
        ? { estado: 'error', data: null, error }
        : data
          ? { estado: 'datos', data, error: null }
          : { estado: 'vacio', data: null, error: null };
      if (lectura.estado !== 'error' && genInicio === generacion) {
        leidas.set(clave, lectura);
      }
      return lectura;
    })
    .finally(() => {
      if (enVuelo.get(clave)?.promesa === promesa) {
        enVuelo.delete(clave);
      }
    });

  enVuelo.set(clave, { promesa, generacion: genInicio });
  return promesa;
}
