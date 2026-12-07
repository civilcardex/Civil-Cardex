/** Config compartida de los visores 3D (aparatos/epc/rci (Red Contra Incendio)) — una sola fuente: desincronizar tipografía o FOV entre
 * visores rompe encuadres y consistencia visual en silencio. */

/** Fuente monoespaciada de overlays/etiquetas/botones de los visores 3D. Vive en la capa baja
 *  (constants) para que `lib/` no dependa de `components/`; aquí se re-exporta. */
export { MONO_3D } from '../../constants/typography';

/** FOV de la cámara persp de los visores 3D (los encuadres derivan su tan(half-fov) de aquí). */
export const FOV_3D = 50;
