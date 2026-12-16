/** Inventario de reglas normativas parametrizables. Cada regla lleva fuente verificada, edición,
 *  numeral, ámbito y estado; ninguna referencia internacional se presenta como requisito local.
 *  Ej: PE-AF-VMAX gobierna la celda de velocidad de AF en Perú con IS.010 2.3.f. */
import type { PaisCodigo } from '../../constants/jurisdiction.ts';

export type RedNormativa = 'af' | 'ac' | 'san' | 'll' | 'gas' | 'rci' | 'ep' | 'bom';

/** Clasificación de la regla, NO resultado de evaluar el proyecto. */
export type ClaseRegla =
  'local' | 'referencial' | 'criterio' | 'no_aplica' | 'pendiente' | 'revision_manual';

export interface MagnitudRegla {
  operador: '<=' | '>=';
  valor?: number;
  /** Límites por diámetro nominal en pulgadas; una fila ausente deja el caso PENDIENTE. */
  porDn?: Record<string, number>;
  unidad: string;
}

export interface ReglaNormativa {
  id: string;
  pais: PaisCodigo;
  titulo: string;
  red: RedNormativa;
  tabla: string;
  ubicacion: string;
  entrada: string;
  documento: string;
  edicion: string;
  numeral: string;
  url: string;
  clase: ClaseRegla;
  magnitud?: MagnitudRegla;
  /** Motivo de no aplicabilidad o de la pendiente; se muestra en la tooltip. */
  nota?: string;
}

/** Fuente oficial de Perú: IS.010 (DS 017-2012). Velocidades 2.3.f y presiones 2.3.c/d. */
const IS010 =
  'https://cdn.www.gob.pe/uploads/document/file/2366675/60%20IS.010%20INSTALACIONES%20SANITARIAS%20PARA%20EDIFICACIONES%20DS%20N%C2%B0%20017-2012.pdf?v=1677250657';
const RENISDA = 'https://datos.siarh.gob.bo/biblioteca/355';
const RIDAA = 'https://www.bcn.cl/leychile/navegar?idNorma=207101';
const RES90902 =
  'https://gestornormativo.creg.gov.co/gestor/entorno/docs/resolucion_minminas_90902_2013.htm';
const RES40348 =
  'https://gestornormativo.creg.gov.co/gestor/entorno/docs/resolucion_minminas_40348_2026.htm';
const NAG201 = 'https://www.argentina.gob.ar/normativa/nacional/norma-425486/texto';
const QUITO =
  'https://www.gob.ec/regulaciones/ordenanza-metropolitana-no-124-2026-regimen-comun-materia-prevencion-incendios-licenciamiento-metropolitano';
const A130 = 'https://www.gob.pe/institucion/vivienda/normas-legales/8394201-264-2026-vivienda';
const IPC = 'https://codes-conv.iccsafe.org/content/IPC2027V1.0';
const NFPA13 =
  'https://www.nfpa.org/product/nfpa-13-standard-for-the-installation-of-sprinkler-systems/p0013code';

/** URL pública de la Guía ERAS/AySA (AR). */
const ERAS =
  'https://www.argentina.gob.ar/normativa/nacional/resoluci%C3%B3n-641-2023-396748/texto';

export const REGLAS_NORMATIVAS: ReglaNormativa[] = [
  {
    id: 'CO-AF-VMAX',
    pais: 'CO',
    titulo: 'Velocidad máxima de agua fría y caliente',
    red: 'af',
    tabla: 'Diseño de redes · Agua fría y caliente',
    ubicacion: 'celda de velocidad del tramo',
    entrada: 'velocidad calculada del tramo y diámetro nominal',
    documento: 'NTC 1500',
    edicion: '2023',
    numeral: 'cap. 7 (la cifra no aparece en el texto)',
    url: '',
    clase: 'criterio',
    magnitud: { operador: '<=', valor: 2.5, unidad: 'm/s' },
    nota: 'La NTC fija el método pero no la cifra: 2,5 m/s es criterio de diseño de la app hasta cotejar el numeral.',
  },
  {
    id: 'CO-AF-PAPARATO',
    pais: 'CO',
    titulo: 'Presión mínima en aparato sanitario',
    red: 'af',
    tabla: 'Diseño de redes · Agua fría y caliente',
    ubicacion: 'celda de presión del aparato crítico',
    entrada: 'presión residual calculada en el aparato',
    documento: 'NTC 1500',
    edicion: '2023',
    numeral: 'Tab. 7.4.3',
    url: '',
    clase: 'local',
    magnitud: { operador: '>=', valor: 3, unidad: 'm.c.a.' },
  },
  {
    id: 'CO-SAN-PEND',
    pais: 'CO',
    titulo: 'Pendiente mínima de ramal de descarga',
    red: 'san',
    tabla: 'Diseño de redes · Sanitaria',
    ubicacion: 'celda de pendiente del tramo',
    entrada: 'diámetro nominal y pendiente del ramal horizontal',
    documento: 'NTC 1500',
    edicion: '2023',
    numeral: '8.3 (tabla de pendientes)',
    url: '',
    clase: 'local',
    magnitud: {
      operador: '>=',
      porDn: { '1.5': 2, '2': 2, '3': 1, '4': 1, '6': 0.5, '8': 0.3 },
      unidad: '%',
    },
  },
  {
    id: 'CL-AF-VMAX',
    pais: 'CL',
    titulo: 'Velocidad máxima en red interior',
    red: 'af',
    tabla: 'Diseño de redes · Agua fría y caliente',
    ubicacion: 'celda de velocidad del tramo',
    entrada: 'velocidad calculada del tramo',
    documento: 'RIDAA DS 50/2003',
    edicion: '2002 · NCh 2485',
    numeral: 'art. 52',
    url: RIDAA,
    clase: 'local',
    magnitud: { operador: '<=', valor: 2, unidad: 'm/s' },
    nota: '2,5 m/s solo para exterior/distribución principal; la red interior va a 2,0.',
  },
  {
    id: 'CL-SAN-LIM',
    pais: 'CL',
    titulo: 'Límites de velocidad en desagüe (referencia NCh 1105)',
    red: 'san',
    tabla: 'Diseño de redes · Sanitaria',
    ubicacion: 'celda de velocidad del tramo',
    entrada: 'velocidad calculada del tramo',
    documento: 'NCh 1105 · RIDAA',
    edicion: 'DS 50/2003',
    numeral: 'RIDAA art. 37 (UEH y ventilación)',
    url: RIDAA,
    clase: 'referencial',
    magnitud: { operador: '<=', valor: 4, unidad: 'm/s' },
  },
  {
    id: 'EC-AF-VMAX',
    pais: 'EC',
    titulo: 'Velocidad máxima de agua fría y caliente',
    red: 'af',
    tabla: 'Diseño de redes · Agua fría y caliente',
    ubicacion: 'celda de velocidad del tramo',
    entrada: 'velocidad calculada del tramo',
    documento: 'NEC-11 Cap. 16',
    edicion: '2011 (reemplazo sin publicar)',
    numeral: 'cap. 16 NHE Agua',
    url: '',
    clase: 'criterio',
    magnitud: { operador: '<=', valor: 2, unidad: 'm/s' },
    nota: '2,0 m/s viene de memorias de Quito 2024: criterio local de diseño, no regla nacional vigente.',
  },
  {
    id: 'EC-SAN-PEND',
    pais: 'EC',
    titulo: 'Pendiente mínima de ramal de descarga',
    red: 'san',
    tabla: 'Diseño de redes · Sanitaria',
    ubicacion: 'celda de pendiente del tramo',
    entrada: 'diámetro nominal y pendiente del ramal',
    documento: 'NEC-11 Cap. 16',
    edicion: '2011 (reemplazo sin publicar)',
    numeral: 'cap. 16 desagüe',
    url: '',
    clase: 'criterio',
    magnitud: { operador: '>=', porDn: { '2': 1, '3': 1, '4': 1, '6': 1, '8': 1 }, unidad: '%' },
    nota: 'Pendiente del 1 % tomada de memorias de Quito: criterio de diseño, no norma nacional vigente.',
  },
  {
    id: 'AR-AF-VMAX',
    pais: 'AR',
    titulo: 'Velocidad máxima según Guía ERAS/AySA',
    red: 'af',
    tabla: 'Diseño de redes · Agua fría y caliente',
    ubicacion: 'celda de velocidad del tramo',
    entrada: 'velocidad calculada del tramo',
    documento: 'Guía ERAS/AySA',
    edicion: 'Res. 641/2023',
    numeral: 'ámbito de la concesión AySA',
    url: ERAS,
    clase: 'criterio',
    magnitud: { operador: '<=', valor: 3, unidad: 'm/s' },
    nota: 'Fuera del ámbito AySA aplica la norma municipal o del prestador: el límite es criterio hasta verificarla.',
  },
  {
    id: 'PE-AF-VMAX',
    pais: 'PE',
    titulo: 'Velocidad máxima de red interior por diámetro nominal',
    red: 'af',
    tabla: 'Diseño de redes · Agua fría y caliente',
    ubicacion: 'celda de velocidad del tramo',
    entrada: 'caudal de diseño y diámetro interior del tramo',
    documento: 'RNE IS.010',
    edicion: 'DS 017-2012',
    numeral: 'art. 7 · 2.3.f (tabla)',
    url: IS010,
    clase: 'local',
    magnitud: {
      operador: '<=',
      porDn: { '0.5': 1.9, '0.75': 2.2, '1': 2.48, '1.25': 2.85, '1.5': 3, '2': 3 },
      unidad: 'm/s',
    },
  },
  {
    id: 'PE-AF-PRED',
    pais: 'PE',
    titulo: 'Presión en la condición de red pública',
    red: 'af',
    tabla: 'Diseño de redes · Agua fría y caliente',
    ubicacion: 'comprobación general de presión de entrada',
    entrada: 'presión garantizada por el prestador en hora de mayor consumo',
    documento: 'RNE OS.050',
    edicion: 'DS 017-2012',
    numeral: '4.8',
    url: IS010,
    clase: 'local',
    magnitud: { operador: '>=', valor: 10, unidad: 'm.c.a.' },
  },
  {
    id: 'PE-AF-PAPARATO',
    pais: 'PE',
    titulo: 'Residual dinámica en aparato ordinario',
    red: 'af',
    tabla: 'Diseño de redes · Agua fría y caliente',
    ubicacion: 'celda de presión del aparato crítico',
    entrada: 'presión residual calculada en el aparato',
    documento: 'RNE IS.010',
    edicion: 'DS 017-2012',
    numeral: '2.3.d',
    url: IS010,
    clase: 'local',
    magnitud: { operador: '>=', valor: 2, unidad: 'm.c.a.' },
  },
  {
    id: 'PE-SAN-PEND',
    pais: 'PE',
    titulo: 'Pendiente mínima de ramales de descarga',
    red: 'san',
    tabla: 'Diseño de redes · Sanitaria',
    ubicacion: 'celda de pendiente del tramo',
    entrada: 'diámetro interior y pendiente del ramal horizontal',
    documento: 'RNE IS.010',
    edicion: 'DS 017-2012',
    numeral: '6.2.c (tabla de pendientes)',
    url: IS010,
    clase: 'local',
    magnitud: { operador: '>=', porDn: { '2': 2, '3': 1.5, '4': 1, '6': 1, '8': 1 }, unidad: '%' },
  },
  {
    id: 'BO-AF-VMAX',
    pais: 'BO',
    titulo: 'Velocidad máxima por diámetro interior',
    red: 'af',
    tabla: 'Diseño de redes · Agua fría y caliente',
    ubicacion: 'celda de velocidad del tramo',
    entrada: 'caudal y diámetro interior',
    documento: 'RENISDA',
    edicion: '3.ª revisión, jul-2011',
    numeral: '1.10 · Tab. 1.5',
    url: RENISDA,
    clase: 'local',
    magnitud: {
      operador: '<=',
      porDn: {
        '0.5': 1.6,
        '0.75': 2,
        '1': 2.3,
        '1.5': 2.5,
        '2': 2.5,
        '2.5': 2.5,
        '3': 2.5,
        '4': 2.5,
      },
      unidad: 'm/s',
    },
  },
  {
    id: 'BO-SAN-PEND',
    pais: 'BO',
    titulo: 'Pendiente mínima de ramal de descarga',
    red: 'san',
    tabla: 'Diseño de redes · Sanitaria',
    ubicacion: 'celda de pendiente del tramo',
    entrada: 'pendiente del ramal horizontal de desagüe',
    documento: 'RENISDA',
    edicion: '3.ª revisión, jul-2011',
    numeral: 'capítulo de desagüe · tabla 1.5',
    url: RENISDA,
    clase: 'local',
    magnitud: { operador: '>=', valor: 2, unidad: '%' },
  },
  {
    id: 'BO-LL-PEND',
    pais: 'BO',
    titulo: 'Pendiente mínima de aguas pluviales',
    red: 'll',
    tabla: 'Diseño de redes · Lluvias',
    ubicacion: 'celda de pendiente del tramo pluvial',
    entrada: 'pendiente del ramal o canal pluvial',
    documento: 'RENISDA',
    edicion: '3.ª revisión, jul-2011',
    numeral: 'capítulo de aguas pluviales',
    url: RENISDA,
    clase: 'local',
    magnitud: { operador: '>=', valor: 1, unidad: '%' },
  },
  {
    id: 'CL-AF-PMAX-PEND',
    pais: 'CL',
    titulo: 'Presión máxima estática: sin cifra local verificada',
    red: 'af',
    tabla: 'Diseño de redes · Agua fría y caliente',
    ubicacion: 'comprobación general de presión máxima',
    entrada: 'presión estática en el punto más bajo',
    documento: 'RIDAA',
    edicion: 'DS 50/2003',
    numeral: 'art. 52 · NCh 2485 (cifra pendiente)',
    url: RIDAA,
    clase: 'pendiente',
    nota: '45 m.c.a. se retira como máximo normativo hasta cotejar su respaldo; no se usa como límite.',
  },
  {
    id: 'CO-GAS-VIGENCIA',
    pais: 'CO',
    titulo: 'Vigencia del reglamento técnico de gas interior',
    red: 'gas',
    tabla: 'Diseño de redes · Gas',
    ubicacion: 'comprobación general de vigencia',
    entrada: 'fecha del proyecto frente a la vigencia de la norma',
    documento: 'Res. 90902/2013 prorrogada por Res. 40348/2026',
    edicion: '2026',
    numeral: 'art. 1 de la prórroga (12 meses)',
    url: RES40348,
    clase: 'local',
    magnitud: { operador: '>=', valor: 0, unidad: 'fecha de vigencia' },
    nota: `Texto base: ${RES90902}`,
  },
  {
    id: 'AR-GAS-NAG201',
    pais: 'AR',
    titulo: 'Norma aplicable según tipo de instalación de gas',
    red: 'gas',
    tabla: 'Diseño de redes · Gas',
    ubicacion: 'comprobación general de norma aplicable',
    entrada: 'tipo de instalación (domiciliaria/industrial)',
    documento: 'NAG-201:2026 (Res. 468/2026); NAG-200 domiciliaria en revisión',
    edicion: '2026',
    numeral: 'art. 1',
    url: NAG201,
    clase: 'local',
    nota: 'La consulta de actualización de NAG-200 es una propuesta, no norma vigente.',
  },
  {
    id: 'EC-RCI-VISTO',
    pais: 'EC',
    titulo: 'Visto bueno de planos contra incendio en Quito',
    red: 'rci',
    tabla: 'Diseño de redes · Incendios',
    ubicacion: 'comprobación general de obligación local',
    entrada: 'jurisdicción y evidencia del visto bueno',
    documento: 'Ordenanza Metropolitana 124-2026',
    edicion: '2026',
    numeral: 'régimen común de prevención de incendios',
    url: QUITO,
    clase: 'revision_manual',
    nota: 'Solo jurisdicción del Distrito Metropolitano de Quito.',
  },
  {
    id: 'PE-RCI-OBLIG',
    pais: 'PE',
    titulo: 'Obligación local de rociadores y edición de NFPA',
    red: 'rci',
    tabla: 'Diseño de redes · Incendios',
    ubicacion: 'comprobación general de obligación local',
    entrada: 'ocupación, riesgo y expediente con edición NFPA',
    documento: 'RNE A.130',
    edicion: 'DS 017-2012',
    numeral: 'art. 162 · propuesta 264-2026 pendiente',
    url: A130,
    clase: 'revision_manual',
    nota: 'La propuesta de dotaciones no rige hasta acto aprobatorio.',
  },
  {
    id: 'CL-LL-INTENSIDAD',
    pais: 'CL',
    titulo: 'Intensidad de lluvia local para predimensionamiento',
    red: 'll',
    tabla: 'Diseño de redes · Lluvias',
    ubicacion: 'celda de intensidad de diseño',
    entrada: 'localidad, estación, duración, periodo de retorno e intensidad',
    documento: 'IPC 2027 cap. 11',
    edicion: '2027',
    numeral: 'cap. 11 (referencia de predimensionamiento)',
    url: IPC,
    clase: 'criterio',
    nota: '100 mm/h es supuesto editable de borrador, no dato normativo local.',
  },
  {
    id: 'INT-NFPA13',
    pais: 'CO',
    titulo: 'Referencia internacional de diseño de rociadores',
    red: 'rci',
    tabla: 'Diseño de redes · Incendios',
    ubicacion: 'celda de hidráulica de rociadores',
    entrada: 'área de operación, densidad y presión',
    documento: 'NFPA 13',
    edicion: '2025',
    numeral: 'referencia de predimensionamiento',
    url: NFPA13,
    clase: 'referencial',
    nota: 'Cuando el expediente exige otra edición, la tabla cita esa edición.',
  },
];

export function reglasPorPaisRed(pais: PaisCodigo | null, red: RedNormativa): ReglaNormativa[] {
  if (!pais) return [];
  return REGLAS_NORMATIVAS.filter((r) => r.pais === pais && r.red === red);
}
