/**
 * Resumen de accesorios del BRAZO de un ramal RCI (Red Contra Incendio): a partir de las
 * cantidades estándar de la fila (c45…ret, en el orden FIT/LEQ de tables.ts) y del texto de
 * especiales (esp: «VA+DF»), arma las partes
 * para la tabla y el total corregido de longitud equivalente (Leq, en m)
 * (LEQ[dn] × cfOf(C) × (id/ref40)^4.87, con C de Hazen-Williams del material y sistema,
 * + la longitud equivalente adicional guardada leqOtros, en m directos, igual que en
 * hydraulics.ts). Solo lectura: esta función nunca escribe la fila.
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
import type { FilaRamalRci } from './rows.ts';

/** Etiquetas de las siete columnas de accesorios, en el orden de la tabla. */
const FIT_INFO: {
  cod: 'c45' | 'c90' | 'clr' | 'tee' | 'mar' | 'comp' | 'ret';
  corto: string;
}[] = [
  { cod: 'c45', corto: 'codo 45°' },
  { cod: 'c90', corto: 'codo 90°' },
  { cod: 'clr', corto: 'codo 90° radio largo' },
  { cod: 'tee', corto: 'tee giro' },
  { cod: 'mar', corto: 'válvula mariposa' },
  { cod: 'comp', corto: 'válvula compuerta' },
  { cod: 'ret', corto: 'válvula retención' },
];

/** Etiqueta corta de los especiales del catálogo por defecto;
 *  los códigos fuera de esta lista usan el nombre del catálogo en minúscula o el código. */
const ESP_CORTOS: Record<string, string> = {
  VA: 'válvula de alarma',
  DF: 'detector de flujo',
  CW: 'cheque wafer',
  VG: 'válvula de globo',
  VAN: 'válvula angular',
  FY: 'filtro en Y',
};

interface BrazoAccessoriesRes {
  partes: { nombre: string; n: number }[];
  total: number | null;
  vacio: boolean;
}

/** Lista los accesorios del brazo y su longitud equivalente total. Ej: en acero húmedo de 4 pulgadas, un codo y una tee suman 9,15 m. */
export function brazoAccessories(
  fila: Pick<FilaRamalRci, 'dn' | 'dnUsado' | 'mat' | 'esp'> &
    Partial<
      Pick<FilaRamalRci, 'c45' | 'c90' | 'clr' | 'tee' | 'mar' | 'comp' | 'ret' | 'leqOtros'>
    >,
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

  const partes: BrazoAccessoriesRes['partes'] = [];
  let fitSuma = 0;
  let espSuma = 0;
  let algo = false;

  FIT_INFO.forEach(({ cod, corto }, i) => {
    const n = num(fila[cod]) ?? 0;
    if (n <= 0) return;
    algo = true;
    fitSuma += n * (leqArr?.[i] ?? 0);
    partes.push({ nombre: corto, n });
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
      algo = true;
      return;
    }
    const v = num(it.valor) || 0;
    /* Modos del catálogo: LD = L/D × diámetro interior, Leq = metros directos, dp = pérdida
     *  directa en psi (NO suma longitud; el detalle la muestra como «—»). */
    const unit = it.modo === 'Leq' ? v : it.modo === 'LD' && id !== null ? (v * id) / 1000 : null;
    if (n <= 0) return;
    algo = true;
    espSuma += n * (unit ?? 0);
    partes.push({
      nombre: ESP_CORTOS[cod] || (it.nombre ? it.nombre.toLowerCase() : cod.toLowerCase()),
      n,
    });
  });

  /* Longitud equivalente adicional guardada (leqOtros, en m): viaja tal cual al cálculo
   * (network R-03 → hydraulics la suma sin corregir). Solo lectura: si es > 0 el brazo
   * «tiene algo» aunque no haya accesorio estándar ni especial. */
  const leqOtros = num(fila.leqOtros) ?? 0;
  if (leqOtros > 0) algo = true;

  return {
    partes,
    total: factor !== null ? fitSuma * factor + espSuma + leqOtros : null,
    vacio: !algo,
  };
}
