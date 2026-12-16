import type { ComponenteEpc } from './epc3dTypes.ts';
export { ETIQUETAS } from './epcLabels.ts';
export { COMP_DESC } from './epcDescriptions.ts';

/** Los 13 componentes del esquema 3D del ep (Equipo de Presión) —tanque hidroneumático, moto
 *  bomba, VFD (Variador de Frecuencia), tableros, tuberías…— cada uno con id, nombre y color.
 *  Los consumen la escena 3D (useEpc3DScene) y la barra lateral. */
export const COMPONENTES: ComponenteEpc[] = [
  {
    id: 1,
    name: 'Tanque hidroneumático',
    modelKey: 'epc_esquema',
    color: '#388bfd',
  },
  {
    id: 2,
    name: 'Moto bomba',
    modelKey: 'epc_esquema',
    color: '#007fff',
  },
  {
    id: 3,
    name: 'Variador de frecuencia VFD',
    modelKey: 'epc_esquema',
    color: '#3fb950',
  },
  {
    id: 4,
    name: 'Tablero de control',
    modelKey: 'epc_esquema',
    color: '#3fb950',
  },
  {
    id: 5,
    name: 'Tablero de potencia',
    modelKey: 'epc_esquema',
    color: '#f0a830',
  },
  {
    id: 6,
    name: 'Filtro / canastilla de succión',
    modelKey: 'epc_esquema',
    color: '#7d8590',
  },
  {
    id: 7,
    name: 'Tubería de succión',
    modelKey: 'epc_esquema',
    color: '#f85149',
  },
  {
    id: 8,
    name: 'Válvula de retención (cheque)',
    modelKey: 'epc_esquema',
    color: '#f0a830',
  },
  {
    id: 9,
    name: 'Tubería de descarga',
    modelKey: 'epc_esquema',
    color: '#f85149',
  },
  {
    id: 10,
    name: 'Manómetro',
    modelKey: 'epc_esquema',
    color: '#7d8590',
  },
  {
    id: 11,
    name: 'Válvula de corte',
    modelKey: 'epc_esquema',
    color: '#f0a830',
  },
  {
    id: 12,
    name: 'Junta flexible antivibratoria',
    modelKey: 'epc_esquema',
    color: '#7d8590',
  },
  {
    id: 13,
    name: 'Presostato',
    modelKey: 'epc_esquema',
    color: '#c9a96e',
  },
];

/** Posición [x,y,z] en metros de cada pieza GLB (modelo 3D binario glTF) que arma la escena:
 *  el esquema completo, la tapa del tanque y la mampostería. */
export const GLB_POSITIONS: Record<string, [number, number, number]> = {
  epc_esquema: [0.103, -1, -0.521],
  tapa_tanque: [0, 0.928, -0.05],
  mamposteria: [0.003, -1.1, -0.054],
};

/** Escalas no-uniformes de ajuste fino del HTML original (null = uniforme 1). */
export const GLB_SCALE_OVERRIDE: Record<string, [number, number, number] | null> = {
  epc_esquema: null,
  tapa_tanque: [0.8, 3.333, 1.038],
  mamposteria: [0.8, 1.3, 1.034],
};

/** Ruta pública del modelo GLB (modelo 3D binario glTF) por clave. Ej: 'epc_esquema' ->
 *  /models/epc/epc_esquema.glb. */
export const GLB_URL = (key: string): string => `/models/epc/${key}.glb`;
