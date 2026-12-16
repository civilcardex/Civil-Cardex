/** Perfiles normativos por país: cada país usa SUS propios valores y SU norma citada con
 *  artículo + URL + fecha. Nada se hereda en silencio: donde la norma fija método pero no el
 *  valor numérico del chequeo, el valor se declara como criterio de verificación de la app con
 *  su referencia técnica. Ej: Perú separa 10 en red (OS.050 4.8) de 2 en aparato (IS.010 2.3.d).
 *  Fuentes: investigación 2026-10. */
import { normalizarPais } from './jurisdiction.ts';

export interface FuenteNorma {
  /** Cita exacta por red: artículo + URL + fecha de consulta, o 'criterio de verificación de la
   *  app' cuando la norma fija el método pero no el valor numérico. Ej: 'RNE IS.010 2.3.d (gob.pe, 2026-10-16)'. */
  af: string;
  san: string;
  ll: string;
  gas: string;
  rci: string;
}

/** Respaldo de UNA comprobación (no del país entero): 'local' = numeral nacional verificado;
 *  'referencial' = norma técnica internacional de referencia; 'criterio' = supuesto de diseño de
 *  la app o del proyectista; 'pendiente' = sin numeral local cotejado; 'revision_manual' =
 *  depende de la jurisdicción, el municipio o el prestador. */
export type ClaseNorma = 'local' | 'referencial' | 'criterio' | 'pendiente' | 'revision_manual';

/** Clasificación por comprobación del perfil: cada límite declara SU respaldo en vez de heredar
 *  una marca global del país (antes `ref: true` marcaba «norma en verificación» incluso cifras
 *  con artículo verificado, p. ej. la velocidad por DN de Perú en IS.010 2.3.f). */
export interface ClasesNorma {
  afVel: ClaseNorma;
  afPresion: ClaseNorma;
  sanVel: ClaseNorma;
  sanFt: ClaseNorma;
  sanPend: ClaseNorma;
  ll: ClaseNorma;
  gas: ClaseNorma;
  rci: ClaseNorma;
}

export interface PerfNormas {
  id: string;
  nombre: string;
  /** Agua fría/caliente (tabla de diseño): velocidad mín/máx (m/s), presión mínima de RED (red pública en entrega, m.c.a. (metros de columna de agua)), presión mínima en APARATO (punto más desfavorable, m.c.a.) y presión máxima del sistema (m.c.a.). Ej: Perú separa 10 en red (OS.050) de 2 en aparato (IS.010 2.3.d). */
  af: {
    vMin: number;
    vMax: number;
    /** Velocidad máxima por diámetro NOMINAL (pulgadas) cuando la norma da tabla (p. ej. PE IS.010 2.3.f, BO RENISDA Tab.1.5). */
    vMaxPorDn?: Record<string, number>;
    pMinRed: number;
    pMinAparato: number;
    pMax: number;
  };
  /** Sanitaria y lluvias por gravedad: velocidad (m/s), llenado máximo y/D y fuerza tractiva en DOS niveles: ftMin (mínimo normativo — por debajo = NO CUMPLE) y ftRec (recomendado de diseño — por debajo = aviso). Ej: CO ftMin 0.10 (NTC 1500) / ftRec 0.15 (RAS 2000 D.4.3). */
  san: { vMin: number; vMax: number; ydMax: number; ftMin: number; ftRec: number };
  /** Pendiente mínima (%) por diámetro nominal en pulgadas (diámetros mayores: la última que aplique). Ej: CO '2"→2.0, 3"→1.0, 4"→1.0, 6"→0.5, ≥8"→0.3' (NTC 1500 8.3). */
  sanPendMin: Record<string, number>;
  /** Gas: pérdida de presión máxima (mbar) y velocidad máxima (m/s). */
  gas: { dpMax: number; vMax: number };
  /** La norma que se le muestra al usuario para cada red. */
  norma: { af: string; san: string; ll: string; gas: string; rci: string };
  /** Etiqueta de referencia que cita la memoria del equipo de presión para pmin/pmax. Ej: 'NTC 1500 Tab.3'. */
  refPmin: string;
  refPmax: string;
  /** Fuente verificable por red (artículo + URL + fecha). 'pendiente' = valor heredado sin artículo. */
  fuente: FuenteNorma;
  /** Respaldo de cada comprobación; gobierna la cita de los tooltips y las tablas. */
  clase: ClasesNorma;
}

const CO: PerfNormas = {
  id: 'CO',
  nombre: 'Colombia',
  /* Hay valores sin artículo verificado: se marcan como criterio de la app, nunca como norma. */
  clase: {
    afVel: 'criterio', // V máx 2,5 sin cifra en el texto de la NTC 1500
    afPresion: 'local', // NTC 1500:2023 Tab. 7.4.3 / 7.4.8
    sanVel: 'criterio', // 0,45–4,0 m/s: criterio hasta verificar artículo
    sanFt: 'criterio', // 0,10 / 0,15 kg/m²: criterio de la app
    sanPend: 'local', // NTC 1500:2023 8.3 (tabla de pendientes)
    ll: 'local', // NTC 1500:2023 13.3
    gas: 'local', // Res. 90902/2013
    rci: 'local', // NSR-10 Título J
  },
  af: { vMin: 0.5, vMax: 2.5, pMinRed: 5, pMinAparato: 3, pMax: 50 },
  san: { vMin: 0.45, vMax: 4.0, ydMax: 0.75, ftMin: 0.1, ftRec: 0.15 },
  sanPendMin: { '1.5': 2.0, '2': 2.0, '3': 1.0, '4': 1.0, '6': 0.5, '8': 0.3 },
  gas: { dpMax: 9.81, vMax: 10 },
  norma: {
    af: 'NTC 1500:2023 (instalación interior)',
    san: 'NTC 1500:2023 (desagüe interior)',
    ll: 'NTC 1500:2023 13.3',
    gas: 'Res. 90902/2013 · NTC 2505',
    rci: 'NSR-10 Título J · NFPA 13/14',
  },
  refPmin: 'NTC 1500:2023 Tab. 7.4.3 — presión por aparato',
  refPmax: 'NTC 1500:2023 7.4.8 — 552 kPa (≈56,25 m.c.a.), no NSR-10 H (geotecnia)',
  fuente: {
    af: 'NTC 1500:2023 Cap.7. Res. 0330/2017 + 799/2021 rige SOLO infraestructura pública (derogó RAS 2000). V máx 2,5 sin cifra en el texto: criterio de la app.',
    san: 'NTC 1500:2023 Cap.8. FT 0,10/0,15 y v 0,45–4,0: criterio de la app hasta verificar artículo. Res. 0330/2017 no aplica a desagüe interior.',
    ll: 'NTC 1500:2023 13.3 (aguas lluvias de edificaciones). Res. 0330/2017 es para redes públicas.',
    gas: 'Res. 90902/2013 + 41385/2017 y NTC 2505 (instalaciones internas). NTC 3728 es gasoductos/redes de distribución, NO instalación interior. dpMax/vMax: criterio de la app.',
    rci: 'NSR-10 Título J (D.926/2010 y mods.) según uso y grupo de ocupación (J.2.4-1/J.4.3.x); sin umbral general de 24 m. NFPA 13/14 por remisión.',
  },
};

export const NORMAS_PAIS: PerfNormas[] = [
  CO,
  {
    ...CO,
    id: 'PE',
    nombre: 'Perú',
    clase: {
      ...CO.clase,
      afVel: 'local', // IS.010 2.3.f (tabla por DN)
      afPresion: 'local', // IS.010 2.3.c/d + OS.050 4.8
      sanVel: 'local', // IS.010 6.2
      sanFt: 'criterio', // FT sin artículo en IS.010
      sanPend: 'local', // IS.010 6.2.c
      ll: 'pendiente', // IS.010 7 sin tabla numérica
      gas: 'criterio', // EM.040 local, ΔP/v sin numeral verificado
      rci: 'revision_manual', // A.130 obliga por ocupación
    },
    af: {
      vMin: 0.6,
      vMax: 3.0,
      vMaxPorDn: { '0.5': 1.9, '0.75': 2.2, '1': 2.48, '1.25': 2.85, '1.5': 3.0, '2': 3.0 },
      pMinRed: 10,
      pMinAparato: 2,
      pMax: 50,
    },
    san: { vMin: 0.6, vMax: 4.0, ydMax: 0.75, ftMin: 0.1, ftRec: 0.15 },
    sanPendMin: { '2': 2.0, '3': 1.5, '4': 1.5, '6': 1.0, '8': 1.0 },
    norma: {
      af: 'RNE IS.010 2.3.f (tabla por DN)',
      san: 'RNE IS.010 6 (desagüe interior)',
      ll: 'RNE IS.010 7 (edificaciones)',
      gas: 'RNE EM.040 (RM 341-2018)',
      rci: 'RNE A.130 · NFPA 13',
    },
    refPmin: 'RNE IS.010 2.3.d — 2 m.c.a. en aparato',
    refPmax: 'RNE IS.010 2.3.c — estática máx 50 m.c.a.',
    fuente: {
      af: 'IS.010 2.3.f: v mín 0,60 y máx por DN (15→1,90 · 20→2,20 · 25→2,48 · 32→2,85 · ≥40→3,00). 2.3.c estática máx 50, 2.3.d salida en aparato mín 2 (salvo automáticos). pMinRed 10 de OS.050 4.8 (red pública, demanda máx. horaria). Emisor MVCS/VIVIENDA, no DIGESA/MINSA.',
      san: 'IS.010 6.2.c: pendiente ≥1 % para DN ≥100 mm y ≥1,5 % para DN ≤75 mm (interior). No transferir OS.070 (red pública) al desagüe interior. FT 0,10/0,15 sin artículo en IS.010: criterio de la app.',
      ll: 'IS.010 7.1/7.2 (rejillas ≥2× conducto de elevación); CE.040 rige drenaje urbano, NO edificaciones. Sin tabla de velocidad/pendiente para lluvia: PENDIENTE.',
      gas: 'RNE EM.040 + RM 341-2018 (NNT 111.011/321.121); dpMax 9,81 mbar y vMax 10 sin artículo verificado: criterio de la app. Sin «grupo de actualización 2026».',
      rci: 'RNE A.130 arts. 66–70 (vivienda), cap. X (montantes), 161–162 (rociadores según NFPA 13). NTP 350.043-1 = extintores (NFPA 10), NO montantes.',
    },
  },
  {
    ...CO,
    id: 'EC',
    nombre: 'Ecuador',
    clase: {
      ...CO.clase,
      afVel: 'criterio', // NEC-11 (2011) sin reemplazo vigente publicado
      afPresion: 'criterio', // memorias de Quito 2024, no regla nacional
      sanVel: 'criterio',
      sanFt: 'criterio',
      sanPend: 'criterio', // pendiente 1 % por memorias locales
      ll: 'pendiente', // sin capítulo oficial vigente
      gas: 'criterio', // NEC-SB-IG local; límites de la app
      rci: 'revision_manual', // NEC-HS-CI + visto bueno municipal
    },
    af: { vMin: 0.6, vMax: 2.0, pMinRed: 15, pMinAparato: 5, pMax: 50 },
    san: { vMin: 0.6, vMax: 4.0, ydMax: 0.75, ftMin: 0.1, ftRec: 0.15 },
    sanPendMin: { '2': 1.0, '3': 1.0, '4': 1.0, '6': 1.0, '8': 1.0 },
    norma: {
      af: 'NEC-11 Cap.16 NHE Agua (texto 2011 — sustituto oficial PENDIENTE)',
      san: 'NEC-11 Cap.16 desagüe (vigencia PENDIENTE)',
      ll: 'NEC-11 Cap.16 desagüe (vigencia PENDIENTE)',
      gas: 'NEC-SB-IG · NTE INEN 2295',
      rci: 'NEC-HS-CI',
    },
    refPmin: 'NEC-11 Cap.16 Tabla 16.1 (2–15 m.c.a. por aparato) — texto 2011, vigencia PENDIENTE',
    refPmax: 'NEC-11 Cap.16 17.b — 50 m.c.a. en nudo de consumo (texto 2011)',
    fuente: {
      af: 'NEC-11 Cap.16 (texto histórico 2011; MIT no publica hoy capítulo hidrosanitario de reemplazo → PENDIENTE). 2,0 m/s y 5 m.c.a. vienen de memorias de Quito 2024: criterio local de diseño, NO regla nacional. 2,5 era envolvente antigua.',
      san: 'NEC-11 Cap.16 desagüe (pendiente 1 % y UD según memorias de Quito): criterio de diseño local, no norma nacional vigente verificada. Límites Manning: criterio de la app.',
      ll: 'Sin capítulo oficial vigente publicado en el portal MIT → PENDIENTE. No reutilizar límites de AF/san como norma de lluvias.',
      gas: 'NEC-SB-IG (2021, MIT) + NTE INEN 2295; dpMax/vMax: criterio de verificación de la app.',
      rci: 'NEC-HS-CI: Contra Incendios (AM 015-19, RO 70, vigente 29-04-2020). NEC-11 17 ya no rige incendios. Sin umbral de 24 m ni edición NFPA verificada.',
    },
  },
  {
    ...CO,
    id: 'CL',
    nombre: 'Chile',
    clase: {
      ...CO.clase,
      afVel: 'local', // RIDAA DS 50/2003 art. 52
      afPresion: 'local', // RIDAA 52.f + NCh 2485
      sanVel: 'referencial', // NCh 1105 como referencia
      sanFt: 'criterio',
      sanPend: 'pendiente', // artículo exacto de RIDAA pendiente
      ll: 'criterio', // intensidad supuesta
      gas: 'local', // DS 66/2007
      rci: 'local', // OGUC 4.3.9
    },
    af: {
      vMin: 0.6,
      vMax: 2.0, // red interior; 2,5 solo exterior/distribución principal (RIDAA art. 52)
      vMaxPorDn: {},
      pMinRed: 15,
      pMinAparato: 4, // 4 m.c.a. en artefacto más desfavorable (RIDAA 52); 14 es tras medidor
      pMax: 45,
    },
    san: { vMin: 0.6, vMax: 4.0, ydMax: 0.75, ftMin: 0.1, ftRec: 0.15 },
    sanPendMin: { '2': 2.0, '3': 1.0, '4': 1.0, '6': 0.5, '8': 0.3 },
    norma: {
      af: 'RIDAA D.S.50/2002 Art.52 · NCh 2485',
      san: 'RIDAA Art.37 · NCh 1105 (ref.)',
      ll: 'RIDAA · OGUC 4.4',
      gas: 'DS 66/2007 (SEC)',
      rci: 'OGUC Título 4 Cap.III (4.3.x) · RIDAA Art.53',
    },
    refPmin:
      'RIDAA Art.52.f + NCh 2485 — 14 m.c.a. tras medidor; 4 m.c.a. en aparato (7 con medios mecánicos)',
    refPmax: 'pendiente (45 operativo; NCh 691 rige solo red pública)',
    fuente: {
      af: 'RIDAA D.S.50/2002 Art.52: v ≤2,0 red interior / ≤2,5 exterior-distribución principal; excepción con justificación técnica ante SISS. Presión: 4 m.c.a. en artefacto más desfavorable (7 si hay elevación mecánica); 14 m.c.a. tras medidor es NCh 2485, NO presión en cada aparato. vMin 0,6: criterio de la app.',
      san: 'RIDAA Art.37 (UEH) + ventilación; NCh 1105 vMin 0,60 en tubo lleno. FT 0,10/0,15: criterio de la app, sin citar RAS 2000.',
      ll: 'RIDAA · OGUC 4.4 (artículo exacto pendiente).',
      gas: 'DS 66/2007 Reglamento de Instalaciones Interiores y Medidores de Gas (BCN idNorma=263058). Sin «mod. DS 13/2026» (no verificada). dpMax/vMax: criterio de la app.',
      rci: 'OGUC 4.3.9 exige estanque y red contra incendio según RIDAA D.S.50 y mods.; RIDAA Art.53 da bocas de 25 mm (húmeda) y DN ≥100 mm / 24 L/s a 50 m.c.a. (seca). NFPA 13 solo vía Estudio de Seguridad (4.3.2), edición pendiente. DS 44/2022 es SST, NO incendio.',
    },
  },
  {
    ...CO,
    id: 'AR',
    nombre: 'Argentina',
    clase: {
      ...CO.clase,
      // La Guía ERAS solo rige en el ámbito de AySA: fuera depende de municipio/prestador,
      // así que se aplica como criterio documentado hasta que exista norma local verificada.
      afVel: 'criterio',
      afPresion: 'criterio',
      sanVel: 'criterio',
      sanFt: 'criterio',
      sanPend: 'criterio',
      ll: 'criterio',
      gas: 'local', // NAG-200 / NAG-201
      rci: 'revision_manual', // normativa territorial
    },
    af: { vMin: 1.0, vMax: 3.0, pMinRed: 10, pMinAparato: 10, pMax: 40 },
    norma: {
      af: 'Guía ERAS/AySA Res. 641/2023 (ámbito AySA)',
      san: 'Guía ERAS (Res. 641/2023, ámbito AySA)',
      ll: 'Guía ERAS (Res. 641/2023, ámbito AySA)',
      gas: 'NAG-200 (1982) + mods. vigentes (ENReGE)',
      rci: 'Normativa territorial · IRAM 3597 (hidrantes)',
    },
    refPmin: 'Guía ERAS/AySA — 10 m.c.a. mín en red (ámbito AySA; 40 pendiente)',
    refPmax: 'pendiente (40 operativo, sin fuente nacional verificada)',
    fuente: {
      af: 'Res. 641/2023 aprobó la Guía ERAS; art. 4 INVITA a CABA/municipios a adoptarla → NO es requisito nacional. Ve 1–3 m/s y 10 m.c.a. aplican al ámbito de la concesión AySA; fuera de él: PENDIENTE de norma local. Antes citaba ENRE por error (electricidad).',
      san: 'Guía ERAS Res. 641/2023, solo ámbito AySA (pendientes 1:20–1:100). Fuera de él, verificar exigencia local. Límites Manning: criterio de la app.',
      ll: 'Guía ERAS Res. 641/2023, ámbito AySA; fuera de él PENDIENTE.',
      gas: 'NAG-200 (1982) con mods. 1188/99, 1189/99, 2705/02, 2019-283, 2024-395: caída artefacto↔medidor ≤1 mbar (10 mm c.a.) apdo. 5.3. Res. 753/2025 es consulta pública del proyecto, NO norma vigente. vMax 10 sin fuente: criterio de la app.',
      rci: 'IRAM 3517-2 = mantenimiento de extintores, NO montantes. Usar IRAM 3597 (hidrantes/bocas) y normativa territorial de ocupación; NFPA 13 como diseño, sin exigencia legal universal.',
    },
    gas: { dpMax: 1.0, vMax: 10 },
  },
  {
    ...CO,
    id: 'BO',
    nombre: 'Bolivia',
    clase: {
      ...CO.clase,
      afVel: 'local', // RENISDA 1.10 Tab. 1.5
      afPresion: 'local', // RENISDA 1.11
      sanVel: 'local', // RENISDA desagüe
      sanFt: 'criterio',
      sanPend: 'local',
      ll: 'local',
      gas: 'local', // ANH Anexo 5
      rci: 'local', // DS 2995
    },
    /* H sanPendMin propio (plan 2026-12-01): RENISDA §descarga 2 % para DN 75 y 1 % para
     *  DN ≥ 100. DN menores SIN fila local → chequeo PENDIENTE (no heredar CO en silencio). */
    sanPendMin: { '3': 2.0, '4': 1.0 },
    af: {
      vMin: 0.6,
      vMax: 2.5,
      vMaxPorDn: {
        '0.5': 1.6,
        '0.75': 2.0,
        '1': 2.3,
        '1.5': 2.5,
        '2': 2.5,
        '2.5': 2.5,
        '3': 2.5,
        '4': 2.5, // DN 100 mm: Tab.1.5 → 2,5 m/s (18 L/s)
      },
      pMinRed: 10,
      pMinAparato: 2,
      pMax: 40,
    },
    norma: {
      af: 'RENISDA (interior) · NB 689:2004 (red pública)',
      san: 'RENISDA (interior) · NB 688 (red pública)',
      ll: 'RENISDA',
      gas: 'ANH Anexo 5 (ANH/DS1996-A05)',
      rci: 'DS 2995 (SIPPCI) · NFPA 13 (diseño)',
    },
    refPmin: 'RENISDA — 2 m.c.a. dinámica mínima en consumo (salvo recomendación del proveedor)',
    refPmax: 'RENISDA — 40 m.c.a. estática máxima (NB 689 rige solo red pública)',
    fuente: {
      af: 'RENISDA 3.ª revisión (jul-2011), ámbito urbano >2.000 hab.: art.1.11 2 m.c.a. dinámica y 40 m.c.a. estática; art.1.10 Tab.1.5 velocidad por DN (15→1,6 · 20→2,0 · 25→2,3 · 40→2,5 · 50/60/75/100→2,5). DN 32 sin fila → PENDIENTE. NB 689:2004 art.1.2/1.3 es sistema de abastecimiento, no presión interior.',
      san: 'RENISDA para desagüe interior; NB 688 para alcantarillado público. Límites Manning: criterio de la app.',
      ll: 'RENISDA (artículo exacto pendiente).',
      gas: 'Anexo 5 ANH/DS1996-A05 v2 (RAN 0036/2016): v máx 15 m/s, pérdida ≤1,0 mbar desde medidor hasta artefacto más lejano; presión 23 mbar en BP / hasta 0,4 bar en media. Cláusulas 34.3/34.4.',
      rci: 'DS 2995 (23-11-2016): riesgo bajo → extintores; medio → extintores + bocas de fuego + detección/alarma; alto → + rociadores (arts. 25/26). Sin clasificación → PENDIENTE. NFPA 13 es criterio de diseño, no exigencia legal verificada.',
    },
    gas: { dpMax: 1.0, vMax: 15 },
  },
];

/** Países eliminados del desplegable por no tener norma nacional verificable (ni valores propios
 *  ni artículos): sus proyectos existentes caen en Colombia por el fallback de perfilDe, sin
 *  migrar el texto guardado. Si un país vuelve con matriz verificada, se re-agrega su bloque.
 *  Ej: un proyecto guardado con pais='México' sigue mostrando '—' y calcula con CO. */
export const PAISES_ELIMINADOS = [
  'MX',
  'VE',
  'PY',
  'UY',
  'GT',
  'HN',
  'SV',
  'NI',
  'CR',
  'PA',
  'CU',
  'DO',
];

/** Perfil del país del proyecto; si no se reconoce, cae en Colombia. Ej: 'CL' → los rangos de Chile. */
export function perfilDe(pais: string | undefined): PerfNormas {
  const n = (pais || '').trim().toLowerCase();
  if (!n) return CO;
  return NORMAS_PAIS.find((p) => p.nombre.toLowerCase() === n || p.id.toLowerCase() === n) ?? CO;
}

/** Etiqueta corta de la clase de una comprobación (para tablas y tooltips). */
export function etiquetaClase(clase: ClaseNorma): string {
  switch (clase) {
    case 'local':
      return 'norma local';
    case 'referencial':
      return 'referencia técnica';
    case 'criterio':
      return 'criterio de diseño';
    case 'pendiente':
      return 'pendiente de numeral local';
    case 'revision_manual':
      return 'revisión manual';
  }
}

/** Cita de la norma CON la clase de esa comprobación: solo declara el límite la cifra que lo
 *  tiene; una referencia o un supuesto nunca se presentan como norma local.
 *  Ej: Perú velocidad → '(RNE IS.010 ...)'; Perú FT → '(criterio: RNE IS.010 ...)'. */
function cita(norma: string, clase: ClaseNorma): string {
  return clase === 'local' ? `(${norma})` : `(${etiquetaClase(clase)}: ${norma})`;
}

/** Velocidad permitida en af (Agua Fria)/ac (Agua Caliente) con la cita del país, para los tooltips. Ej: Colombia → '0,5 – 2,5 m/s (criterio: NTC 1500:2023 …)'. */
export function rangoAfTxt(pais: string | undefined): string {
  const p = perfilDe(pais);
  return `${p.af.vMin.toFixed(2).replace('.', ',')}–${p.af.vMax.toFixed(2).replace('.', ',')} m/s ${cita(p.norma.af, p.clase.afVel)}`;
}

/** Rango de velocidad sanitaria + cita normativa del país — para tooltips. Ej: '0,45 – 4 m/s (NTC 1500:2023 …)'. */
export function rangoSanTxt(pais: string | undefined): string {
  const p = perfilDe(pais);
  return `${p.san.vMin.toFixed(2).replace('.', ',')}–${p.san.vMax.toFixed(2).replace('.', ',')} m/s ${cita(p.norma.san, p.clase.sanVel)}`;
}

/** Fuerza tractiva mínima en sanitaria (kg/m²): si el agua llega con menos, los sólidos se estancan. Ej: '0,10 kg/m² (criterio: NTC 1500:2023 …)'. */
export function ftTxt(pais: string | undefined): string {
  const p = perfilDe(pais);
  return `${p.san.ftMin.toFixed(2).replace('.', ',')} kg/m² ${cita(p.norma.san, p.clase.sanFt)}`;
}

/** Límites de gas del país (velocidad y pérdida de presión acumulada) + la norma local. Ej: 'V ≤ 10 m/s · ΔP acumulada ≤ 9,81 mbar (Res. 90902/2013)'. */
export function gasTxt(pais: string | undefined): string {
  const p = perfilDe(pais);
  return `V ≤ ${p.gas.vMax} m/s · ΔP acumulada ≤ ${String(p.gas.dpMax).replace('.', ',')} mbar ${cita(p.norma.gas, p.clase.gas)}`;
}

/** Estados de un chequeo contra norma: O.K. / NO CUMPLE / PENDIENTE (sin fila o sin dato). */
export type EstadoChequeo = 'O.K.' | 'NO CUMPLE' | 'PENDIENTE';

export interface ChequeoVelDn {
  estado: EstadoChequeo;
  /** Límite de velocidad aplicado (m/s); null cuando el DN no tiene fila en la tabla. */
  vMaxAplicada: number | null;
  /** Cita normativa que gobernó el resultado (para tooltip y memoria). */
  cita: string;
}

/** Chequeo de velocidad POR DIÁMETRO NOMINAL (plan 2026-12-01, Entrega 2): cuando el perfil
 *  trae tabla por DN (vMaxPorDn), cada DN con fila evalúa contra SU límite y un DN sin fila
 *  queda PENDIENTE (p.ej. BO DN 32 sin fila en RENISDA Tab.1.5). Sin tabla, el límite es el
 *  plano del perfil (af.vMax). El mínimo (af.vMin) aplica en todos los casos con fila.
 *  Ej: PE DN15 a 1,90 m/s -> O.K.; a 2,20 -> NO CUMPLE. BO DN15 a 1,60 -> O.K. en el límite. */
export function chequeoVelocidadDn(
  perfil: PerfNormas,
  velocidadMps: number,
  pulg: number | null,
): ChequeoVelDn {
  const tabla = perfil.af.vMaxPorDn;
  if (tabla && Object.keys(tabla).length > 0) {
    if (pulg == null || !Number.isFinite(pulg)) {
      return {
        estado: 'PENDIENTE',
        vMaxAplicada: null,
        cita: `${perfil.norma.af}: DN sin diámetro resuelto — revisión manual requerida`,
      };
    }
    const clave = Object.keys(tabla).find((k) => Math.abs(parseFloat(k) - pulg) < 0.01);
    if (clave == null) {
      return {
        estado: 'PENDIENTE',
        vMaxAplicada: null,
        cita: `${perfil.norma.af}: sin fila para DN ${pulg}" — revisión manual requerida`,
      };
    }
    const vMax = tabla[clave];
    const cumple = velocidadMps >= perfil.af.vMin && velocidadMps <= vMax;
    return {
      estado: cumple ? 'O.K.' : 'NO CUMPLE',
      vMaxAplicada: vMax,
      cita: `${perfil.norma.af} — v máx ${String(vMax).replace('.', ',')} m/s para DN ${pulg}"`,
    };
  }
  const cumple = velocidadMps >= perfil.af.vMin && velocidadMps <= perfil.af.vMax;
  return {
    estado: cumple ? 'O.K.' : 'NO CUMPLE',
    vMaxAplicada: perfil.af.vMax,
    cita: perfil.norma.af,
  };
}

/** Convierte la velocidad de una fila de diseño (mm/s) antes del límite por diámetro (m/s). Ej: 1900 mm/s en PE DN 15 cumple. */
export function chequeoVelocidadFila(
  perfil: PerfNormas,
  velocidadMms: number,
  pulg: number | null,
): ChequeoVelDn {
  return chequeoVelocidadDn(perfil, velocidadMms / 1000, pulg);
}

/** Verifica la fila solo cuando el país está identificado. Ej: 'México' queda pendiente y no usa límites de Colombia. */
export function chequeoVelocidadProyecto(
  pais: string | undefined,
  velocidadMms: number,
  pulg: number | null,
): ChequeoVelDn {
  const j = normalizarPais(pais);
  if (!j.codigo) {
    return { estado: 'PENDIENTE', vMaxAplicada: null, cita: 'País pendiente de identificación' };
  }
  return chequeoVelocidadFila(perfilDe(j.codigo), velocidadMms, pulg);
}
