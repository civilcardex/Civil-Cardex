/** Maquinaria de extracción de UNA red RCI (Red Contra Incendio) desde los trazos de un piso:
 *  contactos, caminata del tronco, nudos, reparto de accesorios y filas R/T (la API pública
 *  vive en extract.ts). Ej: extraerRedDePiso(piso, 5.3, avisos).red.raiz = 'C'. */
/* Fachada (2026-11-12): la implementación vive en extractNetwork/ — types.ts (formas),
 * puras.ts (tolerancias/geometría) y pipeline.ts (derivación, tronco, nudos y filas R/T). */
export { TECHO_DEF, ALT_DERIV_DEF } from './extractNetwork/puras.ts';
export type { AvisoRci } from './extractNetwork/types.ts';
export { extraerRedDePiso } from './extractNetwork/pipeline.ts';
