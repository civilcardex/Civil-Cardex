/** Identificación de país compartida por Civil Flow y Civil Manager. Guarda el dato original
 *  y solo acepta seis códigos; un dato vacío o desconocido queda PENDIENTE (nunca Colombia por
 *  defecto). Ej: 'PER' → PE; 'México' → {codigo:null, pendiente:true, original:'México'}. */
export const PAISES_ADMITIDOS = ['CO', 'PE', 'EC', 'CL', 'AR', 'BO'] as const;
export type PaisCodigo = (typeof PAISES_ADMITIDOS)[number];

/** Nombre localizado de cada país admitido (lo que aparece en los selectores). */
export const NOMBRES_PAIS: Record<PaisCodigo, string> = {
  CO: 'Colombia',
  PE: 'Perú',
  EC: 'Ecuador',
  CL: 'Chile',
  AR: 'Argentina',
  BO: 'Bolivia',
};

export interface Jurisdiccion {
  /** null = pendiente de corrección por el dueño del proyecto. */
  codigo: PaisCodigo | null;
  nombre: string;
  /** Texto exacto que venía del proyecto, sin normalizar (para corregirlo). */
  original: string;
  pendiente: boolean;
  motivo?: string;
}

/** Alias históricos reconocidos en lectura: códigos ISO de tres letras y nombres sin tilde. */
const ALIAS: Record<string, PaisCodigo> = {
  col: 'CO',
  per: 'PE',
  ecu: 'EC',
  chl: 'CL',
  arg: 'AR',
  bol: 'BO',
  'republica de colombia': 'CO',
  'republica del peru': 'PE',
  'republica del ecuador': 'EC',
  'republica de chile': 'CL',
  'republica argentina': 'AR',
  'estado plurinacional de bolivia': 'BO',
};

const sinTildes = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Normaliza un país leído de BD/localStorage/UI. Nunca devuelve CO por defecto: los datos
 *  históricos eliminados (MX, VE…) y los vacíos quedan marcados como pendientes. */
export function normalizarPais(raw: string | null | undefined): Jurisdiccion {
  const original = String(raw ?? '');
  const clave = sinTildes(original);
  if (!clave) {
    return { codigo: null, nombre: 'País pendiente', original, pendiente: true, motivo: 'vacio' };
  }
  const superior = clave.toUpperCase();
  if ((PAISES_ADMITIDOS as readonly string[]).includes(superior)) {
    return {
      codigo: superior as PaisCodigo,
      nombre: NOMBRES_PAIS[superior as PaisCodigo],
      original,
      pendiente: false,
    };
  }
  const porNombre = (Object.keys(NOMBRES_PAIS) as PaisCodigo[]).find(
    (c) => sinTildes(NOMBRES_PAIS[c]) === clave,
  );
  if (porNombre) {
    return { codigo: porNombre, nombre: NOMBRES_PAIS[porNombre], original, pendiente: false };
  }
  const alias = ALIAS[clave];
  if (alias) {
    return { codigo: alias, nombre: NOMBRES_PAIS[alias], original, pendiente: false };
  }
  return {
    codigo: null,
    nombre: 'País pendiente',
    original,
    pendiente: true,
    motivo: 'desconocido',
  };
}

/** Código normalizado o null (atajo para validaciones de guardado). */
export function codigoPais(raw: string | null | undefined): PaisCodigo | null {
  return normalizarPais(raw).codigo;
}

/** Valida un código antes de guardar: solo los seis admitidos, sin nombre libre. */
export function esCodigoPais(raw: unknown): raw is PaisCodigo {
  return typeof raw === 'string' && (PAISES_ADMITIDOS as readonly string[]).includes(raw);
}
