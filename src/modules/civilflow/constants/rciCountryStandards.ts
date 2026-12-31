/** Norma local de incendios por país: código, rociadores/montantes exigidos, adopción
 *  de NFPA 13/14, norma eléctrica y bloque sísmico — marco legal de la rci (Red Contra Incendio).
 *  Ej: perfilRciDe('Colombia').codLocal = 'NSR-10 Título J (D.926/2010 y mods.)'. */
import { NORMAS_PAIS } from './countryStandards.ts';

/** Perfil RCI de un país: textos de referencia predecibles y editables (siPrev del merge
 *  respeta lo que el usuario digite). Los países sin regla RCI sísmica verificable dejan el
 *  bloque sísmico vacío (BO). */
export interface NormaRciPais {
  /** Código de edificación aplicable (fila «Código local» de Normativa local). */
  codLocal: string;
  /** ¿El código exige rociadores? + artículo típico (referencia, editable). */
  exigeRoc: 'Sí' | 'No';
  refRoc: string;
  /** ¿Exige montantes/gabinetes? + artículo típico. */
  exigeSP: 'Sí' | 'No';
  refSP: string;
  /** Cómo adopta el país a NFPA 13 (obligatorio por reglamento vs referencial). */
  adopNac: string;
  /** Norma eléctrica local. */
  normElec: string;
  /** Bloque sísmico (vacío = sin regla RCI verificable): norma, nombre del parámetro de
   *  referencia y zona típica. Ej: CO → NSR-10 A con Aa/Av. */
  reqSismo?: 'Sí';
  normSis?: string;
  parLabel?: string;
  zonaAuto?: string;
  /** Cita corta para checks y ayudas: la norma de diseño con su marco legal. */
  citaRci: string;
  /** ponytail: override futuro de la tabla HZ (rangos S/L por riesgo) si un país diverge de
   *  NFPA 13. Hoy nadie diverge — vacío en los 6. */
  hz?: never;
}

const CO: NormaRciPais = {
  codLocal: 'NSR-10 Título J (D.926/2010 y mods.)',
  /* El código exige rociadores según uso/ocupación; sin el dato del proyecto verifica la tabla. */
  exigeRoc: 'Sí',
  refRoc: 'J.2.4-1 / J.4.3.x según uso y grupo de ocupación',
  exigeSP: 'Sí',
  refSP: 'J.2.4-1 — tabla de hidrantes por ocupación (sin umbral general de 24 m)',
  adopNac: 'NSR-10 J.2/J.4 remiten a NFPA 13/14/20/72',
  normElec: 'NTC 2050',
  reqSismo: 'Sí',
  normSis: 'NSR-10 A.4 / NFPA 13 cap. 18',
  parLabel: 'Aa / Av (NSR-10 apéndice A-4)',
  zonaAuto: 'Derivada de Aa/Av (Baja · Intermedia · Alta)',
  citaRci: 'NFPA 13 (NSR-10 J — por ocupación)',
};

const PE: NormaRciPais = {
  codLocal: 'RNE A.130 (DS 011-2006, DS 017-2012)',
  exigeRoc: 'Sí',
  refRoc: 'A.130 arts. 66–70 (vivienda) y 161–162 (diseño con NFPA 13)',
  exigeSP: 'Sí',
  refSP: 'A.130 cap. X — gabinetes/montantes (sin NTP 350.043-1)',
  adopNac: 'A.130 art. 162 remite a NFPA 13',
  normElec: 'RNE EM.010',
  reqSismo: 'Sí',
  normSis: 'RNE E.030 / NFPA 13 cap. 18',
  parLabel: 'Z (RNE E.030, 0 < Z ≤ 0,45)',
  zonaAuto: 'Según zona sísmica E.030 (1–4)',
  citaRci: 'NFPA 13 (RNE A.130 — por uso y altura)',
};

const EC: NormaRciPais = {
  codLocal: 'NEC-HS-CI (AM 015-19 · RO 70)',
  exigeRoc: 'Sí',
  refRoc: 'NEC-HS-CI (vigente 29-04-2020; sin umbral verificado)',
  exigeSP: 'Sí',
  refSP: 'NEC-HS-CI (capítulo contra incendios)',
  adopNac: 'NEC-HS-CI con requisitos propios; NFPA como referencia',
  normElec: 'NEC-10',
  reqSismo: 'Sí',
  normSis: 'NEC-11 Peligro sísmico / NFPA 13 cap. 18',
  parLabel: 'Z (NEC-11, espectro de peligro)',
  zonaAuto: 'Según zona sísmica NEC-11',
  citaRci: 'NEC-HS-CI (NFPA 13 como referencia)',
};

const CL: NormaRciPais = {
  codLocal: 'OGUC Título 4 Cap. III · RIDAA D.S.50/2002',
  exigeRoc: 'Sí',
  refRoc: 'OGUC 4.3.2 (Estudio de Seguridad) / 4.3.9 (red de incendio)',
  exigeSP: 'Sí',
  refSP: 'RIDAA art. 53 — red húmeda/seca según altura y uso',
  adopNac: 'NFPA 13 solo vía Estudio de Seguridad (OGUC 4.3.2)',
  normElec: 'NCh Elec. 4/2003',
  reqSismo: 'Sí',
  normSis: 'NCh433/DS61 / NFPA 13 cap. 18',
  parLabel: 'Zona sísmica (NCh433 Of.1996 mod. DS61: 1–3)',
  zonaAuto: 'Según zona NCh433 (1–3)',
  citaRci: 'OGUC 4.3 · RIDAA art.53 (NFPA 13 referencial)',
};

const AR: NormaRciPais = {
  codLocal: 'Normativa territorial · IRAM 3597 (hidrantes)',
  exigeRoc: 'Sí',
  refRoc: 'Normativa territorial de incendio; NFPA 13 como diseño (IRAM 3517-2 no es montante)',
  exigeSP: 'Sí',
  refSP: 'IRAM 3597 — sistemas de hidrantes y bocas de incendio',
  adopNac: 'NFPA 13 como criterio de diseño; exigencia local territorial',
  normElec: 'AEA 90364',
  reqSismo: 'Sí',
  normSis: 'INPRES-CRESPEC / NFPA 13 cap. 18',
  parLabel: 'Zona INPRES (0–4)',
  zonaAuto: 'Según zona INPRES',
  citaRci: 'NFPA 13 (criterio de diseño — normativa territorial)',
};

const BO: NormaRciPais = {
  codLocal: 'DS 2995 (SIPPCI)',
  /* DS 2995 art. 26 clasifica por riesgo: bajo→extintores; medio→+bocas; alto→+rociadores. */
  exigeRoc: 'Sí',
  refRoc: 'DS 2995 art. 26-IV (riesgo alto: rociadores)',
  exigeSP: 'Sí',
  refSP: 'DS 2995 art. 26-III/IV (bocas de fuego); art. 27 abastecimiento',
  adopNac: 'NFPA 13 como criterio de diseño, no exigencia legal verificada',
  normElec: 'NB 777',
  // Sin bloque sísmico: sin regla RCI sísmica boliviana verificable — se deja al criterio.
  citaRci: 'DS 2995 (NFPA 13 como diseño)',
};

/** Perfil RCI por id de país (los 6 activos de NORMAS_PAIS). */
export const NORMAS_RCI_PAIS: Record<string, NormaRciPais> = {
  CO,
  PE,
  EC,
  CL,
  AR,
  BO,
};

/** Perfil RCI por NOMBRE de país (el que guarda el proyecto). Fallback Colombia — también
 *  para los países eliminados (MX/VE/…), igual que perfilDe(). Ej: perfilRciDe('Perú'). */
export function perfilRciDe(nombrePais: string | undefined | null): NormaRciPais {
  const id = idDeNombre(nombrePais);
  return NORMAS_RCI_PAIS[id] || CO;
}

/** Cita corta de la norma RCI del país (para checks y ayudas). Ej: rciTxt('Chile') → 'NFPA 13-2025 (DS 44)'. */
export function rciTxt(nombrePais: string | undefined | null): string {
  return perfilRciDe(nombrePais).citaRci;
}

/** Valor EFECTIVO de un campo Sí/No con defecto de perfil (reqSismo/exigeSP/exigeRoc): el digitado
 *  manda; vacío o «Por determinar» toma el del perfil del país. Las verificaciones deben leer este
 *  valor: el crudo '' no es «sin definir», es el defecto sin digitar. Ej: CO con reqSismo '' → 'Sí'. */
export function valorPaisEfectivo(
  e:
    | {
        local?: {
          reqSismo?: string | null;
          exigeSP?: string | null;
          exigeRoc?: string | null;
        } | null;
        meta?: { pais?: string | null } | null;
      }
    | null
    | undefined,
  campo: 'reqSismo' | 'exigeSP' | 'exigeRoc',
): 'Sí' | 'No' {
  const v = String(e?.local?.[campo] ?? '').trim();
  if (v === 'Sí' || v === 'No') return v;
  const p = perfilRciDe(e?.meta?.pais);
  return campo === 'reqSismo' ? (p.reqSismo ? 'Sí' : 'No') : p[campo];
}

/** ¿El proyecto requiere diseño sísmico? Atajo de valorPaisEfectivo para 'reqSismo'. Ej: perfil CO → true aunque el campo esté vacío. */
export function requiereSismo(
  e:
    | {
        local?: { reqSismo?: string | null } | null;
        meta?: { pais?: string | null } | null;
      }
    | null
    | undefined,
): boolean {
  return valorPaisEfectivo(e, 'reqSismo') === 'Sí';
}

/* Reutiliza el índice de NORMAS_PAIS (nombre→id, eliminados → CO) sin duplicarlo. */
function idDeNombre(nombre: string | undefined | null): string {
  const n = (nombre || '').trim().toLowerCase();
  if (!n) return 'CO';
  const activo = NORMAS_PAIS.find((p) => p.nombre.toLowerCase() === n);
  if (activo) return activo.id;
  const porId = NORMAS_PAIS.find((p) => p.id.toLowerCase() === n);
  return porId ? porId.id : 'CO';
}
