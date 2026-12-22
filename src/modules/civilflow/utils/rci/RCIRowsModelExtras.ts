/** Modelo de filas EXTRAS de la UI de diseño RCI (Red Contra Incendio) — PARTE 2: cards de
 *  bomba/tanque, rectángulo de fuego, resumen de hidráulica y mapa de navegación. Los conteos
 *  sísmicos se re-exportan desde seismicRows.ts. Ej:
 *  kvDemandas(R.bomba)[1].v = "500,0" (la demanda D2 de los montantes del ejemplo). */

import { num } from '../../lib/rci/hydraulics.ts';
import type { KvRci } from './RCIRowsModel.ts';
import { fmt } from './RCIRowsModel2.ts';
import type {
  BombaResult,
  Criterios,
  Demanda,
  Edificio,
  FilaRoute,
  RedResult,
  RouteResult,
  TanqueResult,
} from '../../lib/rci/types.ts';

/* ============================ 5. Cards de bomba y tanque ============================ */

/** Una fila de «Demandas en la brida de descarga» (demTable del HTML): la demanda con su
 *  caudal y las presiones de descarga, succión y neta, cada una en su columna. */
export interface FilaDemandaBrida {
  l: string;
  /** Q (gpm). */
  Q: string;
  /** P de descarga (psi). */
  Pdes: string;
  /** P de succión (psi). */
  Psuc: string;
  /** P neta = descarga − succión (psi). */
  P: string;
  /** false = D2 sin montantes: la tabla escribe «No aplica» en las cuatro columnas. */
  aplica: boolean;
}

/** Filas de "Demandas" (demTable): D1 rociadores + mangueras y D2 montantes, como el HTML. */
export function filasDemandasBrida(b: BombaResult): FilaDemandaBrida[] {
  const f = (l: string, d: Demanda | null | undefined): FilaDemandaBrida =>
    d
      ? {
          l,
          Q: fmt(d.Q, 1),
          Pdes: fmt(d.Pdes, 1),
          Psuc: fmt(d.Psuc, 1),
          P: fmt(d.P, 1),
          aplica: true,
        }
      : { l, Q: 'No aplica', Pdes: '', Psuc: '', P: '', aplica: false };
  return [f('D1 rociadores + mangueras', b.D1), f('D2 montantes', b.D2)];
}

/** Card "Selección" (selTable): los puntos de la curva NFPA 20 y el motor comercial. */
export function kvSeleccion(b: BombaResult, qrManual?: unknown, margen?: unknown): KvRci[] {
  const mg = num(margen);
  return [
    {
      l: 'Caudal nominal',
      v: fmt(b.Qnom, 0),
      u: 'gpm',
      nota: num(qrManual) !== null ? 'Adoptado manualmente' : 'Tamaño estándar NFPA 20',
      hl: true,
    },
    {
      l: 'Presión neta nominal',
      v: fmt(b.Pnom, 0),
      u: 'psi',
      nota:
        mg !== null ? `Máx. demanda × (1 + ${fmt(mg * 100, 0)} %)` : 'Máx. demanda × (1 + margen)',
      hl: true,
    },
    {
      l: 'Presión a caudal cero (churn)',
      v: fmt(b.Pchurn, 1),
      u: 'psi',
      nota: '≤ 140 % de la nominal',
    },
    { l: 'Presión mínima al 150 %', v: fmt(b.P150, 1), u: 'psi', nota: '≥ 65 % de la nominal' },
    {
      l: 'Presión máxima del sistema',
      v: fmt(b.Pmaxsis, 1),
      u: 'psi',
      nota: 'Churn + estática máx. de succión',
    },
    /* fmt del HTML sin decimales explícitos = 2 (las dos potencias). */
    { l: 'Potencia al caudal nominal', v: fmt(b.HPr), u: 'HP' },
    { l: 'Potencia al 150 %', v: fmt(b.HP150), u: 'HP' },
    {
      l: 'Motor comercial mínimo',
      v: fmt(b.HPmot, 1),
      u: 'HP',
      nota: 'Sin sobrecarga hasta el 150 %',
      hl: true,
    },
    {
      l: 'Succión / descarga mínimas',
      v: `${b.DsucMin}" / ${b.DdesMin}"`,
      nota: 'Tabla resumen NFPA 20',
    },
    { l: 'Válvulas de manguera del cabezal', v: `${b.Ncab} × 2½"`, nota: 'Tabla resumen NFPA 20' },
  ];
}

/** Una fila de «Cuarto de bombas: descarga» (cbTable del HTML): concepto con el valor de D1
 *  (rociadores) y de D2 (montantes) en columnas separadas. */
export interface FilaCuartoBomba {
  l: string;
  /** Valor de D1 (piso que gobierna); «—» sin ruta válida. */
  d1: string;
  /** Valor de D2 (gabinetes desde Base); «—» sin ruta válida. */
  d2: string;
  u: string;
  /** Fila destacada (hl del HTML: valor en rojo). */
  hl?: boolean;
}

/** Agregado de una ruta (la función agg del HTML): solo si TODAS las filas cerraron. */
interface RutaAgregada {
  /** Caudal de la ruta (gpm). */
  Q: number;
  /** Presión al inicio (psi). */
  Pb: number;
  /** Suma de pérdidas por fricción + accesorios (psi). */
  Pf: number;
  /** Suma de desnivel (psi). */
  Pe: number;
  /** Presión al final (psi; en la brida de la bomba). */
  Pc: number;
  /** Velocidad máxima de la ruta (m/s). */
  V: number;
  dn: string;
  /** Diámetros usados en la ruta, sin repetir y en orden (puede cambiar por tramo). */
  dns: string;
  /** Suma de longitudes equivalentes de accesorios (m). */
  leq: number;
}

/** Agrupa una ruta completa en un solo resumen; null si falta una fila por calcular. */
export function rutaAgregada(rows: FilaRoute[]): RutaAgregada | null {
  let Pf = 0,
    Pe = 0,
    leq = 0,
    V = 0;
  const dns: string[] = [];
  let p0: Extract<FilaRoute, { ok: true }> | null = null;
  let pn: Extract<FilaRoute, { ok: true }> | null = null;
  for (const o of rows) {
    if (!o.ok) return null;
    if (!p0) p0 = o;
    pn = o;
    Pf += o.Pf;
    Pe += o.Pe;
    leq += o.leq || 0;
    if (o.V > V) V = o.V;
    if (o.dnUsed && !dns.includes(o.dnUsed)) dns.push(o.dnUsed);
  }
  if (!p0 || !pn) return null;
  return {
    Q: p0.Q,
    Pb: p0.Pini,
    Pf,
    Pe,
    Pc: pn.Pfin,
    V,
    dn: p0.dnUsed,
    dns: dns.join(' / ') || p0.dnUsed,
    leq,
  };
}

/**
 * Card "Cuarto de bombas" (cbTable): el tramo montante + cuarto para D1 (piso que gobierna) y
 * para D2 (gabinetes desde "Base" hasta "CB"). Sin ruta válida el lado muestra "—".
 * Ej: el ejemplo exige 59.34 psi (D1) y 127.36 psi (D2) en la brida de la bomba.
 */
export function filasCuartoBomba(edif: Edificio, gab: RouteResult | null): FilaCuartoBomba[] {
  /* El tramo del cuarto es el SÚFICO de la ruta (las filas Base→CB van al final tanto en la
   * del piso como en la de gabinetes): se identifica por topología, no por índice fijo ni
   * por nombre. Sin tramo guardado no se inventa uno: se explica. */
  const nCuarto = edif.cuarto.length;
  const sufijo = (rows: FilaRoute[]): FilaRoute[] => (nCuarto ? rows.slice(-nCuarto) : []);
  const hayD1 = !!(edif.gov && edif.gov.res && edif.gov.res.valid);
  const hayD2 = !!(gab && gab.valid);
  const d1 = hayD1 ? rutaAgregada(sufijo(edif.gov!.res!.rows)) : null;
  const d2 = hayD2 ? rutaAgregada(sufijo(gab!.rows)) : null;
  const motivo = nCuarto ? 'Pendiente' : 'Sin tramo Base → CB';
  const lado = (o: RutaAgregada | null, k: keyof RutaAgregada, aplica: boolean, d = 1): string =>
    o ? fmt(o[k] as number, d) : aplica ? motivo : 'No aplica';
  const textoDn = (o: RutaAgregada | null, aplica: boolean): string =>
    o ? `${o.dns} · ${fmt(o.leq)} m` : aplica ? motivo : 'No aplica';
  const filas: FilaCuartoBomba[] = [
    { l: 'Caudal', d1: lado(d1, 'Q', hayD1), d2: lado(d2, 'Q', hayD2), u: 'gpm' },
    {
      l: 'Presión en la base del montante',
      d1: lado(d1, 'Pb', hayD1),
      d2: lado(d2, 'Pb', hayD2),
      u: 'psi',
    },
    {
      l: 'Pérdidas (tubería + accesorios)',
      d1: lado(d1, 'Pf', hayD1, 2),
      d2: lado(d2, 'Pf', hayD2, 2),
      u: 'psi',
    },
  ];
  if ((d1 && Math.abs(d1.Pe) > 0.005) || (d2 && Math.abs(d2.Pe) > 0.005)) {
    filas.push({
      l: 'Desnivel (Pe)',
      d1: lado(d1, 'Pe', hayD1, 2),
      d2: lado(d2, 'Pe', hayD2, 2),
      u: 'psi',
    });
  }
  filas.push(
    {
      l: 'Presión exigida en la brida (CB)',
      d1: lado(d1, 'Pc', hayD1),
      d2: lado(d2, 'Pc', hayD2),
      u: 'psi',
      hl: true,
    },
    { l: 'Velocidad máxima', d1: lado(d1, 'V', hayD1, 2), d2: lado(d2, 'V', hayD2, 2), u: 'm/s' },
    {
      l: 'Ø usado · Leq accesorios',
      d1: textoDn(d1, hayD1),
      d2: textoDn(d2, hayD2),
      u: '',
    },
  );
  return filas;
}

/** Card "Succión" (sucTable): geometría, atmósfera y NPSH disponible al 150 %. */
export function kvSuccion(b: BombaResult, npshr?: unknown, margenNpsh?: unknown): KvRci[] {
  const req = (num(npshr) || 0) + (num(margenNpsh) || 0);
  return [
    { l: 'Ø interno de succión', v: fmt(b.IDs, 1), u: 'mm' },
    { l: 'Longitud total de succión (real + Leq)', v: fmt(b.LtS), u: 'm' },
    { l: 'Velocidad en succión al 150 %', v: fmt(b.Vsuc), u: 'm/s', nota: '≤ 4,57 m/s' },
    { l: 'Presión atmosférica', v: fmt(b.Patm), u: 'm.c.a.' },
    { l: 'Presión de vapor', v: fmt(b.pv), u: 'm.c.a.' },
    { l: 'Pérdidas en succión al 150 %', v: fmt(b.HfS), u: 'm' },
    /* Como el HTML: la nota con el requerido + margen sale siempre (0 m si faltan datos) y
     *  la fila va destacada (hl). */
    {
      l: 'NPSH disponible',
      v: fmt(b.NPSHd),
      u: 'm',
      nota: `Requerido + margen: ${fmt(req, 1)} m`,
      hl: true,
    },
  ];
}

/** Card "Jockey" (jkTable): las tres presiones de arranque/parada de la cadena de bombas. */
export function kvJockey(b: BombaResult): KvRci[] {
  return [
    {
      l: 'Jockey: parada',
      v: fmt(b.JkStop, 0),
      u: 'psi',
      nota: 'Churn + estática mínima de succión',
    },
    { l: 'Jockey: arranque', v: fmt(b.JkStart, 0), u: 'psi', nota: 'Parada − 10 psi' },
    {
      l: 'Bomba principal: arranque',
      v: fmt(b.PpStart, 0),
      u: 'psi',
      nota: 'Arranque jockey − 5 psi',
      hl: true,
    },
  ];
}

/** Card "Tanque" (tqTable): volumen de rociadores, de montantes y el útil que gobierna
 *  (reserva + adicional, sin el consumo del edificio). */
export function kvTanque(t: TanqueResult): KvRci[] {
  return [
    {
      l: 'Volumen rociadores + mangueras',
      v: fmt(t.Vroc, 1),
      u: 'm³',
      nota: `${fmt(t.dur, 0)} min`,
    },
    { l: 'Volumen montantes', v: fmt(t.Vsp, 1), u: 'm³', nota: '30 min' },
    {
      l: 'Volumen útil del tanque',
      v: fmt(t.V, 1),
      u: 'm³',
      nota: 'Mayor de los dos + reserva',
      hl: true,
    },
  ];
}

/* ============================ 6. Rectángulo de fuego ============================ */

/** Los datos que pinta el rectángulo de fuego (drawRect del HTML), en m y rociadores. */
interface RectFuego {
  /** Separación entre rociadores del ramal (m). */
  S: number;
  /** Separación entre ramales (m). */
  L: number;
  /** Rociadores por ramal del lado largo. */
  Nramal: number;
  /** Ramales que cubre el área de diseño. */
  Nramales: number;
  /** Rociadores en operación del área. */
  Nreq: number;
  /** Lado largo del rectángulo teórico, 1,2·√A (m). */
  Llargo: number;
  /** Lado corto, área (m²) / lado largo (m). */
  Acorto: number;
  /** Área de diseño (ft²). */
  Adis: number;
}

/**
 * Datos del rectángulo de fuego de una tipología. Ej: el ejemplo da 11.94 × 8.29 m con 7
 * rociadores (3 + 3 + 1) dentro de un área de 1066.24 ft².
 */
export function datosRectangulo(ro: Criterios): RectFuego {
  const Acorto = ro.Acorto > 0 ? ro.Acorto : (ro.Adis * 0.092903) / Math.max(0.01, ro.Llargo);
  return {
    S: ro.S,
    L: ro.L,
    Nramal: ro.Nramal,
    Nramales: ro.Nramales,
    Nreq: ro.Nreq,
    Llargo: ro.Llargo,
    Acorto,
    Adis: ro.Adis,
  };
}

/* ============================ 7. Soportes sísmicos ============================ */

/** Movidos a seismicRows.ts; se re-exportan aquí para no cambiar a los consumidores. */
export {
  COLG_MONT,
  SIS_4V,
  SIS_LAT,
  SIS_LONG,
  colgConteo,
  colgSep,
  inchOf,
  rangoTipologia,
  sismoConteo,
  type ColgK,
  type ColgTip,
  type SismoK,
  type SismoTip,
} from './seismicRows.ts';

/* ============================ 9. Strip de la derivación ============================ */

/**
 * "A garantizar en la derivación" (el strip dstrip del HTML): caudal y presión que el montante
 * debe entregar en la derivación del piso. null si la red no cierra completa.
 * Ej: stripDerivacion(R.red) del ejemplo = { Q: 128.54, P: 37.70 }.
 */
export function stripDerivacion(red: RedResult | null): { Q: number; P: number } | null {
  if (!red || !red.rt || !red.rt.solved || red.errs.length) return null;
  return { Q: red.rt.Q as number, P: red.rt.P as number };
}

/* ============================ 10. Mapa de navegación ============================ */

/** Una sub-pestaña de una página: id (para RUTA_DE) y título visible. */
interface SubTab {
  id: string;
  l: string;
}

/**
 * Sub-pestañas de cada página de diseño RCI (Red Contra Incendio), con sus títulos: el shell de navegación la consume
 * y RUTA_DE garantiza que todo "Ir al dato" caiga en una sub-pestaña de esta lista.
 * Ej: SUBS_POR_TAB['hidraulica'] = ramales + tramos.
 */
export const SUBS_POR_TAB: Record<string, SubTab[]> = {
  entradas: [
    { id: 'normativa', l: 'Normativa local' },
    { id: 'clasificacion', l: 'Clasificación y riesgo' },
    { id: 'tuberia', l: 'Tubería y mangueras' },
    { id: 'montantes', l: 'Montantes' },
    { id: 'siamesa', l: 'Siamesa' },
    { id: 'seleccion', l: 'Bomba: selección' },
    { id: 'succion', l: 'Succión y NPSH' },
    { id: 'jockey', l: 'Bomba: jockey' },
    { id: 'tanque', l: 'Tanque' },
  ],
  rociadores: [
    { id: 'datos', l: 'Datos del proyecto' },
    { id: 'criterios', l: 'Criterios NFPA 13' },
  ],
  tipologias: [
    { id: 'pisos', l: 'Pisos del edificio' },
    { id: 'tipos', l: 'Resumen de tipologías' },
    { id: 'criterios', l: 'Criterios de diseño' },
    { id: 'rectangulo', l: 'Rectángulo de fuego' },
    { id: 'corte', l: 'Corte esquemático' },
  ],
  hidraulica: [
    { id: 'ramales', l: 'Ramales' },
    { id: 'tramos', l: 'Tramos y nudos' },
  ],
  gabinetes: [{ id: 'ruta', l: 'Ruta de gabinetes' }],
  perfil: [
    { id: 'pisos', l: 'Presiones piso a piso' },
    { id: 'grafico', l: 'Gráfico del perfil' },
  ],
  bomba: [
    { id: 'demanda', l: 'Demandas' },
    { id: 'seleccion', l: 'Selección NFPA 20' },
    { id: 'cuarto', l: 'Cuarto de bombas' },
    { id: 'succion', l: 'Succión' },
    { id: 'jockey', l: 'Jockey' },
    { id: 'tanque', l: 'Tanque' },
  ],
  verificaciones: [{ id: 'todas', l: 'Todas' }],
};

/** Destino de un "Ir al dato": pestaña + sub-pestaña (+ campo exacto si lo hay). */
interface RutaCheck {
  tab: string;
  sub: string;
  /** El path del dato dentro del estado (ej: 'local.reqSismo'). */
  campo?: string;
}

/** Familia (prefijo del path) → sub-pestaña de Entradas. */
const SUB_ENTRADAS: Record<string, string> = {
  local: 'normativa',
  clas: 'clasificacion',
  tub: 'tuberia',
  mang: 'tuberia',
  sp: 'montantes',
  mont: 'montantes',
  sia: 'siamesa',
  tanque: 'tanque',
  pisos: 'seleccion',
};

/** Campos de bomba que viven en la sub-pestaña de selección / de succión. */
const BOMBA_SEL = new Set(['margen', 'qrManual', 'fchurn', 'etaN', 'eta150', 'fs']);
const BOMBA_SUC = new Set([
  'zFondo',
  'hmin',
  'hmax',
  'matSuc',
  'dnSuc',
  'lSuc',
  'c90',
  'tee',
  'comp',
  'chq',
  'altitud',
  'patmManual',
  'tagua',
  'npshr',
  'margenNpsh',
]);

/**
 * Mapa de navegación de las verificaciones: convierte el "go" del motor (Verificacion.go) en la
 * (pestaña, sub-pestaña, campo) donde corregir el dato. Ej: ['entradas','local.reqSismo'] →
 * { tab: 'entradas', sub: 'normativa', campo: 'local.reqSismo' }; ['hidraulica'] → ramales.
 */
export function RUTA_DE(go: string[]): RutaCheck {
  const tab = go[0] || 'verificaciones';
  const campo = go[1] || undefined;
  const path = campo || '';
  const punto = path.indexOf('.');
  const fam = punto >= 0 ? path.slice(0, punto) : '';
  const hoja = punto >= 0 ? path.slice(punto + 1) : '';
  switch (tab) {
    case 'entradas': {
      let sub = SUB_ENTRADAS[fam] || '';
      if (fam === 'bomba')
        sub = BOMBA_SUC.has(hoja)
          ? 'succion'
          : BOMBA_SEL.has(hoja) || !hoja
            ? 'seleccion'
            : 'jockey';
      if (!sub) sub = (SUBS_POR_TAB.entradas[0] || { id: 'normativa', l: '' }).id;
      return campo ? { tab, sub, campo } : { tab, sub };
    }
    case 'rociadores':
      return campo
        ? {
            tab,
            sub: path.startsWith('clas.qr') || path.startsWith('roc.') ? 'datos' : 'criterios',
            campo,
          }
        : { tab, sub: 'criterios' };
    case 'tipologias': {
      /* go = ['tipologias', 'pisos']: el segundo elemento nombra la SUB-pestaña, no un campo
       * (los checks de S/L/DMR no apuntan a una celda concreta). */
      const dato = campo && campo !== 'pisos' ? campo : undefined;
      return dato
        ? { tab: 'tipologias', sub: 'pisos', campo: dato }
        : { tab: 'tipologias', sub: 'pisos' };
    }
    case 'pisos':
      /* Compatibilidad con los go viejos: la pestaña 'pisos' ahora se llama 'tipologias'. */
      return campo
        ? { tab: 'tipologias', sub: 'pisos', campo }
        : { tab: 'tipologias', sub: 'pisos' };
    case 'hidraulica':
      return { tab, sub: (go[2] || '').includes('tramos') ? 'tramos' : 'ramales' };
    case 'gabinetes':
      return { tab, sub: 'ruta' };
    case 'perfil':
      return { tab, sub: 'grafico' };
    case 'bomba':
      return campo ? { tab, sub: 'demanda', campo } : { tab, sub: 'demanda' };
    case 'sismo':
      /* Los criterios de soportes viven ahora en la Guía de diseño: el «Ir al dato» lleva a
       * Verificaciones (donde sale la comprobación) porque la guía es un modal sin ruta. */
      return { tab: 'verificaciones', sub: 'todas' };
    default:
      return { tab: 'verificaciones', sub: 'todas' };
  }
}
