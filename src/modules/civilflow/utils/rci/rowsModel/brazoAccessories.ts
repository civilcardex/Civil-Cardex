/**
 * Resumen de accesorios del BRAZO de un ramal RCI (Red Contra Incendio): a partir de las
 * cantidades estándar de la fila (c45…ret, en el orden FIT/LEQ de tables.ts), del texto de
 * especiales (esp: «VA+DF») y de la «otra longitud equivalente» (leqOtros), arma las partes
 * con sus longitudes equivalentes (Leq, en m) y el total corregido igual que el cálculo
 * (LEQ[dn] × cfOf(C) × (id/ref40)^4.87, con C de Hazen-Williams del material y sistema).
 * Puro: sin React ni storage. Ej: 1 codo 90° + 1 tee en 4" acero húmedo → Leq 9,15 m.
 */

import { parseEsp, num } from '../../../lib/rci/hydraulics.ts';
import {
  LEQ,
  PIPES,
  canonicalRciPipeMaterial,
  cfOf,
  cOf,
  ESP_DEF,
  type EspAcc,
} from '../../../lib/rci/tables.ts';
import { fmtEs } from '../../../lib/rci/fmtEs.ts';
import type { FilaRamalRci } from './rows.ts';

/** Los 7 accesorios estándar (columnas de TuberiaRow), con nombre corto para el resumen y
 *  nombre NFPA (National Fire Protection Association) completo para el detalle. Ej: la tee
 *  con giro aparece como «tee giro» en el botón y «Tee o cruz con giro de 90°» en el modal. */
const FIT_INFO: {
  cod: 'c45' | 'c90' | 'clr' | 'tee' | 'mar' | 'comp' | 'ret';
  corto: string;
  largo: string;
}[] = [
  { cod: 'c45', corto: 'codo 45°', largo: 'Codo 45°' },
  { cod: 'c90', corto: 'codo 90°', largo: 'Codo 90° estándar' },
  { cod: 'clr', corto: 'codo 90° radio largo', largo: 'Codo 90° radio largo' },
  { cod: 'tee', corto: 'tee giro', largo: 'Tee o cruz con giro de 90°' },
  { cod: 'mar', corto: 'válvula mariposa', largo: 'Válvula de mariposa' },
  { cod: 'comp', corto: 'válvula compuerta', largo: 'Válvula de compuerta' },
  { cod: 'ret', corto: 'válvula retención', largo: 'Válvula de retención (cheque)' },
];

/** Etiqueta corta de los especiales del catálogo por defecto (para el resumen del botón);
 *  los códigos fuera de esta lista usan el nombre del catálogo en minúscula o el código. */
const ESP_CORTOS: Record<string, string> = {
  VA: 'válvula de alarma',
  DF: 'detector de flujo',
  CW: 'cheque wafer',
  VG: 'válvula de globo',
  VAN: 'válvula angular',
  FY: 'filtro en Y',
};

/** Clave de escritura de un accesorio del brazo sobre la fila de tubería: las 7 estándar
 *  (en el orden FIT/LEQ) o la «otra longitud equivalente». La retención (ret) se acepta por
 *  compatibilidad pero la UI NO la deja elegir nueva (fuera del alcance del diseño). */
export type ClaveAccesorioRamal =
  'c45' | 'c90' | 'clr' | 'tee' | 'mar' | 'comp' | 'ret' | 'leqOtros';

/** Una línea del detalle de accesorios del brazo: estándar NFPA o especial del catálogo. */
export interface ParteBrazo {
  /** Clave: 'c45'…'ret' (orden FIT/LEQ) o el código del especial ('DF', 'VA'…). */
  cod: string;
  /** Etiqueta corta para el resumen del botón: «codo 90°», «tee giro», «detector de flujo». */
  nombre: string;
  /** Nombre completo (NFPA o el nombre del catálogo) para la columna Accesorio del detalle. */
  nombreLargo: string;
  /** Cantidad registrada en la fila (0 = sin unidades). */
  n: number;
  /** Leq (longitud equivalente) por unidad en m SIN corrección, según la tabla NFPA o el
   *  modo del especial (LD usa el diámetro interior; Leq es metros directos); null si no
   *  aplica (modo dp: pérdida directa en psi) o falta el Ø para resolver la tabla. */
  leqUnit: number | null;
  /** n × leqUnit (m, sin corrección); null cuando leqUnit es null. */
  subtotal: number | null;
  /** true si viene del texto de especiales (esp) y no de una columna estándar. */
  especial: boolean;
  /** true si NO admite nueva selección en la UI (la retención queda fuera del alcance del
   *  diseño de ramales): solo se conserva el valor ya guardado. */
  fija?: boolean;
}

/** Resultado del resumen del brazo de un ramal. */
export interface BrazoAccessoriesRes {
  /** Las 7 partes NFPA SIEMPRE (con n=0 si no hay) + los especiales parseados de esp. */
  partes: ParteBrazo[];
  /** Leq total en m con la MISMA corrección del cálculo (× cfOf(C) × (id/ref40)^4.87) más
   *  leqOtros y los especiales LD/Leq; null si falta el Ø (dn 'auto' sin resolver), el
   *  material no está en el catálogo de tuberías o no tiene C para el sistema. */
  total: number | null;
  /** Códigos del texto esp SIN entrada en el catálogo (no suman ni al total ni a partes). */
  unk: string[];
  /** true si la fila no registra nada: 7 estándar en 0, sin texto esp y sin leqOtros. */
  vacio: boolean;
}

/** Leq (longitud equivalente, m) del brazo de un ramal: partes + total corregido + códigos
 *  de especiales sin catálogo. Ej: con dn '4"' en acero SCH 40 húmedo, 1 codo 90° + 1 tee
 *  → (3,05 + 6,10) × 1 = 9,15 m. */
export function brazoAccessories(
  fila: Pick<FilaRamalRci, 'dn' | 'dnUsado' | 'mat' | 'esp' | 'leqOtros'> &
    Partial<Pick<FilaRamalRci, 'c45' | 'c90' | 'clr' | 'tee' | 'mar' | 'comp' | 'ret'>>,
  sistema: string,
  cat?: EspAcc[],
): BrazoAccessoriesRes {
  /* Ø efectivo: el resuelto por el cálculo (auto) o el digitado; sin él no hay tabla NFPA. */
  const dn = fila.dnUsado || (fila.dn !== 'auto' ? fila.dn : '');
  const leqArr = LEQ[dn];
  /* Diámetro interior real (mm) del material para la corrección y los especiales LD. */
  const mat = canonicalRciPipeMaterial(fila.mat || undefined);
  const pipe = (PIPES[mat] && dn && PIPES[mat][dn]) || null;
  const id = pipe ? pipe.id : null;
  const ref40 = dn && PIPES['Acero SCH 40'][dn] ? PIPES['Acero SCH 40'][dn].id : null;
  const C = cOf(mat || undefined, sistema);
  const factor = C !== null && id !== null && ref40 ? cfOf(C) * Math.pow(id / ref40, 4.87) : null;

  const partes: ParteBrazo[] = [];
  const unk: string[] = [];
  let fitSuma = 0;
  let espSuma = 0;
  let algo = false;

  FIT_INFO.forEach(({ cod, corto, largo }, i) => {
    const n = num(fila[cod]) ?? 0;
    const unit = leqArr ? leqArr[i] : null;
    if (n > 0) {
      algo = true;
      fitSuma += n * (unit ?? 0);
    }
    partes.push({
      cod,
      nombre: corto,
      nombreLargo: largo,
      n,
      leqUnit: unit,
      subtotal: unit !== null ? n * unit : null,
      especial: false,
      ...(cod === 'ret' ? { fija: true } : {}),
    });
  });

  /* Índice del catálogo por código en MAYÚSCULAS (mismo primer-match que espLoss). */
  const catIdx = new Map<string, EspAcc>();
  (cat || ESP_DEF()).forEach((x) => {
    const k = String(x.cod).toUpperCase();
    if (!catIdx.has(k)) catIdx.set(k, x);
  });
  parseEsp(fila.esp).forEach(({ n, cod, bad }) => {
    const it = bad ? undefined : catIdx.get(cod);
    if (!it) {
      unk.push(cod);
      algo = true;
      return;
    }
    const v = num(it.valor) || 0;
    /* Modos del catálogo: LD = L/D × diámetro interior, Leq = metros directos, dp = pérdida
     *  directa en psi (NO suma longitud; el detalle la muestra como «—»). */
    const unit = it.modo === 'Leq' ? v : it.modo === 'LD' && id !== null ? (v * id) / 1000 : null;
    if (n > 0) {
      algo = true;
      espSuma += n * (unit ?? 0);
    }
    partes.push({
      cod,
      nombre: ESP_CORTOS[cod] || (it.nombre ? it.nombre.toLowerCase() : cod.toLowerCase()),
      nombreLargo: it.nombre || cod,
      n,
      leqUnit: unit,
      subtotal: unit !== null ? n * unit : null,
      especial: true,
    });
  });

  const otros = num(fila.leqOtros) || 0;
  if (otros > 0) algo = true;
  return {
    partes,
    total: factor !== null ? fitSuma * factor + otros + espSuma : null,
    unk,
    vacio: !algo,
  };
}

/** Texto del botón «Accesorios del brazo»: cantidades por nombre y Leq total corregido.
 *  Ej: «1 codo 90° · 1 tee giro — Leq 9,15 m»; vacío devuelve '' (el botón muestra
 *  «+ Agregar»). */
export function textoResumenBrazo(res: BrazoAccessoriesRes): string {
  const con = res.partes.filter((p) => p.n > 0);
  if (con.length === 0) return '';
  const izq = con.map((p) => `${Number.isInteger(p.n) ? p.n : fmtEs(p.n)} ${p.nombre}`).join(' · ');
  return res.total !== null ? `${izq} — Leq ${fmtEs(res.total)} m` : izq;
}
