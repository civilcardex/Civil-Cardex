/** Opciones del desplegable Ø (diametro) de las tablas rci (Red Contra Incendio): las MISMAS
 *  del dibujo, con «Auto» primero (el motor elige el Ø por velocidad máxima). Ej:
 *  diamOpcionesDe('') = ['auto', ...diametros de Acero SCH 40]. */
import { DIAM_BY_MAT, diamListPorMaterial } from '../../constants/engineeringDataMaterials.ts';

/** Opciones del desplegable Ø para un material: diamListPorMaterial resuelve el alias de
 *  migración rci; material vacío/desconocido → la default rci (Acero SCH 40). */
export function diamOpcionesDe(mat: string): string[] {
  const lista = diamListPorMaterial(mat);
  return [
    'auto',
    ...(lista.length ? lista.map((d) => d.n) : (DIAM_BY_MAT['Acero SCH 40'] || []).map((d) => d.n)),
  ];
}
