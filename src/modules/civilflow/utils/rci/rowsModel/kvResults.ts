/** Resultados del cálculo RCI (Red Contra Incendio) en pares etiqueta/valor: las líneas
 *  «etiqueta: valor unidad (nota)» de las tarjetas de solo lectura. Puro. Ej:
 *  kvRociadorDiseno(ro, qrTxt, sistemaTxt)[1] = { l: 'Factor K', v: '5,6', u: 'gpm/psi½' }. */

import { fmtEs as f1 } from '../../../lib/rci/fmtEs.ts';
import type { Criterios, SiaResult } from '../../../lib/rci/types.ts';

/* ============================ Resultados en pares etiqueta/valor ============================ */

/** Una línea de resultados "etiqueta: valor unidad (nota)". */
export interface KvRci {
  l: string;
  v: string;
  u?: string;
  nota?: string;
  /** Valor destacado (el `hl` del HTML: el valor en rojo de incendio). Ej: la presión
   *  exigida en la brida o el NPSH disponible. */
  hl?: boolean;
}

/** Criterios de rociadores — tabla 1 «Rociador y área de diseño» (9 filas, orden del HTML de
 *  referencia). qrTxt/sistemaTxt llegan del PISO BASE de la tipología (no de Entradas).
 *  Ej: con el ejemplo, «Área adoptada» = 1.066,2 ft² (QR −29 %). */
export function kvRociadorDiseno(ro: Criterios, qrTxt: string, sistemaTxt: string): KvRci[] {
  const qr = String(qrTxt || '').trim() === 'Sí';
  const seco = String(sistemaTxt || '').trim() === 'Seco' || ro.FSeco > 1;
  return [
    {
      l: 'Tipo de rociador',
      v: qr ? 'Respuesta rápida (QR)' : 'Respuesta estándar',
      nota: qr
        ? 'Reacciona antes al calor: puede reducir el área de diseño (cap. 19)'
        : 'Sin reducción de área por respuesta rápida',
    },
    {
      l: 'Factor K',
      v: f1(ro.K, 1),
      u: 'gpm/psi½',
      nota: `${f1(ro.K * 14.4, 0)} L/min/bar½ · dato del fabricante`,
    },
    {
      l: 'Presión mínima de operación',
      v: f1(ro.Pmin, 1),
      u: 'psi',
      nota: 'Mínimo 7 psi o la del listado del rociador',
    },
    {
      l: 'Sistema',
      v: seco ? 'Seco' : 'Húmedo',
      nota: seco ? 'Área de diseño +30 %' : 'Tubería llena de agua',
    },
    {
      l: 'Densidad de diseño',
      v: f1(ro.hz.d, 2),
      u: 'gpm/ft²',
      nota: `${f1(ro.hz.d * 40.746, 2)} mm/min · Tabla 19.2.3.1.1`,
    },
    {
      l: 'Área de diseño base',
      v: f1(ro.hz.a, 0),
      u: 'ft²',
      nota: `${f1(ro.hz.a * 0.092903, 1)} m²`,
    },
    {
      l: 'Reducción por rociadores QR',
      v: f1(ro.RedQR * 100, 1),
      u: '%',
      nota: ro.RedQR
        ? `Techo ${f1(ro.HtFt, 1)} ft; y = 55 − 1,5x (10 < x ≤ 20 ft)`
        : 'Solo sistema húmedo, riesgo leve u ordinario y techo ≤ 20 ft',
    },
    {
      l: 'Factor por sistema seco',
      v: f1(ro.FSeco, 2),
      nota: seco ? '+30 % en sistema seco' : 'Sistema húmedo',
    },
    {
      l: 'Área de diseño adoptada',
      v: f1(ro.Adis, 1),
      u: 'ft²',
      nota: `${f1(ro.Adis * 0.092903, 1)} m²`,
    },
  ];
}

/** Criterios de rociadores — tabla 2 «Cobertura y caudales» (9 filas, orden del HTML): S y L
 *  faltantes se muestran «—» (nunca un cero calculado); la distancia a muro se verifica en el
 *  dibujo. Ej: con el ejemplo, «Rociadores requeridos» = 7 (3 ramales × 3; 7 con flujo). */
export function kvRociadorCobertura(ro: Criterios, Nop: number | null): KvRci[] {
  const faltaSL = !(ro.S > 0) || !(ro.L > 0);
  const faltaS = !(ro.S > 0);
  const faltaL = !(ro.L > 0);
  const faltante = [faltaS ? 'S' : '', faltaL ? 'L' : ''].filter(Boolean).join(' y ');
  const notaSL = faltaSL ? `Falta ${faltante} del piso base (Pisos del edificio)` : undefined;
  return [
    {
      l: 'Cobertura máxima por rociador',
      v: f1(ro.Acmax, 0),
      u: 'ft²',
      nota: `${f1(ro.Acmax * 0.092903, 1)} m² · cap. 10`,
    },
    {
      l: 'Separación máxima S / L',
      v: `${f1(ro.hz.s, 1)} / ${f1(ro.hz.l, 1)}`,
      u: 'm',
      nota: 'cap. 10',
    },
    {
      l: 'Área efectiva por rociador',
      v: faltaSL ? '—' : f1(ro.Areal, 1),
      u: 'ft²',
      nota: faltaSL
        ? notaSL
        : `${f1(ro.Areal * 0.092903, 1)} m² · S_ef = ${f1(ro.Sef, 2)} m, L_ef = ${f1(ro.Lef, 2)} m${
            ro.Dmuro > 0 ? ` (Dmuro ${f1(ro.Dmuro, 2)} m)` : ''
          }`,
    },
    {
      l: 'Rociadores requeridos en el área',
      v: faltaSL ? '—' : `${ro.Nreq}`,
      u: 'un',
      nota: faltaSL
        ? notaSL
        : `Redondeo hacia arriba · ${ro.Nramales} ramales × ${ro.Nramal} (último: ${ro.Nultimo})${
            Nop !== null
              ? `. Red seleccionada: ${Nop} con flujo (dato de la red, no el mínimo exigido)`
              : ''
          }`,
    },
    {
      l: 'Caudal mínimo del rociador más remoto',
      v: f1(ro.Q1),
      u: 'gpm',
      nota: `${f1(ro.Q1 * 3.785411784, 1)} L/min = densidad × área efectiva`,
    },
    {
      l: 'Presión del rociador más remoto',
      v: f1(ro.Prem, 1),
      u: 'psi',
      nota: `${f1(ro.Prem / 1.4223, 1)} m.c.a. = máx(Pmin, (Q/K)²)`,
    },
    {
      l: 'Caudal teórico de rociadores',
      v: f1(ro.Qteo, 1),
      u: 'gpm',
      nota: `${f1((ro.Qteo * 3.785411784) / 60, 2)} L/s`,
    },
    {
      l: 'Caudal de mangueras (int. + ext.)',
      v: f1(ro.Qmang, 0),
      u: 'gpm',
      nota: 'Tabla 19.2.3.1.1',
    },
    {
      l: 'Duración del rango',
      v: ro.dmin === ro.dmax ? `${ro.dmin}` : `${ro.dmin}–${ro.dmax}`,
      u: 'min',
      nota: 'Tabla 19.2.3.1.1',
    },
  ];
}

/** Resultados de la siamesa (conexión de bomberos), como renderSiamesa del HTML: seis filas
 *  con unidad y referencia. preqSalida = presión en la salida más remota (nota del caudal).
 *  Ej: el ejemplo pide 125.1 psi con 500 gpm. */
export function kvSiamesa(sia: SiaResult | null, preqSalida?: number | null): KvRci[] {
  if (!sia)
    return [
      {
        l: 'Siamesa',
        v: '—',
        nota: 'se activa cuando el código exige montantes (Normativa local)',
      },
    ];
  const S = sia.S;
  const res = sia.res;
  const pfT = res && res.valid ? res.rows.reduce((a, o) => a + (o.ok ? (o.Pf ?? 0) : 0), 0) : null;
  const letrero = `${sia.combinado ? 'MONTANTE Y ROCIADORES' : 'MONTANTE'}${
    sia.P !== null && sia.P > 150 ? ` ≥ ${Math.ceil(sia.P)} PSI` : ''
  }`;
  return [
    {
      l: 'Presión requerida en las entradas',
      v: sia.P !== null ? f1(sia.P, 1) : '—',
      u: 'psi',
      nota: 'La entrega el carro de bomberos',
    },
    {
      l: 'Caudal de diseño',
      v: sia.Q !== null ? f1(sia.Q, 0) : '—',
      u: 'gpm',
      nota:
        preqSalida !== undefined && preqSalida !== null
          ? `NFPA 14; ${f1(preqSalida)} psi en la salida más remota`
          : 'NFPA 14',
    },
    {
      l: 'Pérdidas por fricción',
      v: pfT !== null ? f1(pfT, 1) : '—',
      u: 'psi',
      nota: 'Montante y tubería de la siamesa',
    },
    {
      l: 'Cota de la siamesa',
      v: f1(sia.z),
      u: 'm',
      nota: 'Sobre el eje de la bomba',
    },
    {
      l: 'Siamesas × entradas de 2½"',
      v: `${Number(S.n) || 1} × ${Number(S.entradas) || 2}`,
      u: 'un',
      nota: S.rosca || 'Rosca del cuerpo de bomberos',
    },
    {
      l: 'Letrero',
      v: letrero,
      nota:
        sia.P !== null && sia.P > 150
          ? 'Más de 150 psi: se indica la presión'
          : '≤ 150 psi: no se exige la presión',
    },
  ];
}
