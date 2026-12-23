/** Tipos compartidos por los módulos de Gabinetes del diseño RCI (Red Contra Incendio): una
 *  fila calculada de la ruta del montante. Ej: FilaGab trae desde/hasta, Leq y resultados. */
import type { filasGabinete } from '../../utils/rci/RCIRowsModel2.ts';

export type FilaGab = ReturnType<typeof filasGabinete>[number];
