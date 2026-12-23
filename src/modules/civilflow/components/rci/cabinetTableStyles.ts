/** Estilos compartidos por las tablas de Gabinetes del diseño RCI (Red Contra Incendio):
 *  encabezados de 12 px y celdas de 14 px compactas. Ej: <th scope="col" style={TH10}>Desde</th>. */
import { TH, TD } from '../../styles/sharedTableStyles.ts';

export const TH10 = { ...TH, fontSize: 12 } as const;
export const TDC = { ...TD, fontSize: 14, padding: '2px 4px' } as const;
