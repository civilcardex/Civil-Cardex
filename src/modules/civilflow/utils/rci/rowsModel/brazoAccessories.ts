/* Leq (longitud equivalente, en m) = LEQ[dn] × cfOf(C) × (id/ref40)^4.87, con C de
 * Hazen-Williams del material y sistema, + leqOtros (longitud equivalente adicional guardada,
 * en m directos, igual que en hydraulics.ts). Solo lectura: nunca escribe la fila. */
/** Resumen de accesorios del BRAZO de un ramal RCI (Red Contra Incendio): partes para la tabla
 *  y el total corregido de Leq (longitud equivalente). Puro: sin React ni storage. Ej: 1 codo
 *  90° + 1 tee en 4" acero húmedo → Leq 9,15 m. */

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

/** Etiquetas de las siete columnas de accesorios, en el orden de la tabla. `corto` = resumen
 *  de la columna Accesorios (HTML lo acorta igual); `nombre` = nombre del modal, el FITN del
 *  HTML («Codo 90° estándar», «Tee o cruz con giro de 90°»…, ped. usuario). */
const FIT_INFO: {
  cod: 'c45' | 'c90' | 'clr' | 'tee' | 'mar' | 'comp' | 'ret';
  corto: string;
  nombre: string;
}[] = [
  { cod: 'c45', corto: 'codo 45°', nombre: 'Codo 45°' },
  { cod: 'c90', corto: 'codo 90°', nombre: 'Codo 90° estándar' },
  { cod: 'clr', corto: 'codo 90° rl', nombre: 'Codo 90° radio largo' },
  { cod: 'tee', corto: 'tee giro', nombre: 'Tee o cruz con giro de 90°' },
  { cod: 'mar', corto: 'v. mariposa', nombre: 'Válvula de mariposa' },
  { cod: 'comp', corto: 'v. compuerta', nombre: 'Válvula de compuerta' },
  { cod: 'ret', corto: 'v. retención (cheque)', nombre: 'Válvula de retención (cheque)' },
];

/** Etiqueta corta de los especiales del catálogo por defecto;
 *  los códigos fuera de esta lista usan el nombre del catálogo en minúscula o el código.
 *  Exportada: el dropdown de cuerpo de ramal (accessoryOptions) titula los especiales
 *  igual que el modal de accesorios. */
export const ESP_CORTOS: Record<string, string> = {
  VA: 'válvula de alarma',
  DF: 'detector de flujo',
  CW: 'cheque wafer',
  VG: 'válvula de globo',
  VAN: 'válvula angular',
  FY: 'filtro en Y',
  VM: 'válvula mariposa',
};

interface BrazoAccessoriesRes {
  partes: { nombre: string; n: number }[];
  total: number | null;
  vacio: boolean;
}

/** Lista los accesorios del brazo y su longitud equivalente total. Ej: en acero húmedo de 4 pulgadas, un codo y una tee suman 9,15 m.
 *  `teePaso` (tee de paso recto del extractor): la columna cuenta una tee por ramal aunque la
 *  unión sea compartida (ped. usuario) — en el conteo por diámetro / hidráulica la tee se
 *  carga una sola vez, en el tramo que gira (fila.tee). Aquí solo se LISTA y suma su Leq. */
export function brazoAccessories(
  fila: Pick<FilaRamalRci, 'dn' | 'dnUsado' | 'mat' | 'esp'> &
    Partial<
      Pick<FilaRamalRci, 'c45' | 'c90' | 'clr' | 'tee' | 'mar' | 'comp' | 'ret' | 'leqOtros'>
    > & { teePaso?: boolean },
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

  /* Tee de paso recto (ped. usuario: se cuenta por ramal en la columna): si la fila además ya
   * trae tee cargada (la que gira), no se duplica. */
  if (fila.teePaso === true && (num(fila.tee) ?? 0) <= 0) {
    algo = true;
    fitSuma += leqArr?.[3] ?? 0;
    partes.push({ nombre: 'tee giro', n: 1 });
  }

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

/** Fila del detalle editable de accesorios (modal): cantidad, Leq unitaria corregida y subtotal. */
export interface AccDetalleFila {
  cod: string;
  nombre: string;
  n: number;
  /** Leq unitaria corregida (m); en especiales `dp`, la pérdida unitaria en psi. null = sin tabla. */
  unit: number | null;
  subtotal: number | null;
  esDp?: boolean;
}

export interface AccDetalle {
  fit: AccDetalleFila[];
  esp: AccDetalleFila[];
  total: number | null;
  dpTotal: number;
  dn: string;
  idMm: number | null;
  C: number | null;
  mat: string | null;
  factor: number | null;
  leqOtros: number;
}

type FilaAcc = Pick<FilaRamalRci, 'dn' | 'dnUsado' | 'mat' | 'esp'> &
  Partial<Pick<FilaRamalRci, 'c45' | 'c90' | 'clr' | 'tee' | 'mar' | 'comp' | 'ret' | 'leqOtros'>>;

/** Detalle por accesorio para el modal (mismo factor y totales que brazoAccessories):
 *  filas FIT completas (con cantidad 0) + especiales del catálogo con su conteo actual. */
export function detalleAccesoriosBrazo(fila: FilaAcc, sistema: string, cat?: EspAcc[]): AccDetalle {
  const dn = fila.dnUsado || (fila.dn !== 'auto' ? fila.dn : '');
  const leqArr = LEQ[dn];
  const mat = canonicalRciPipeMaterial(fila.mat || undefined);
  const pipe = (PIPES[mat] && dn && PIPES[mat][dn]) || null;
  const id = pipe ? pipe.id : null;
  const ref40 = dn && PIPES['Acero SCH 40'][dn] ? PIPES['Acero SCH 40'][dn].id : null;
  const C = cOf(mat || undefined, sistema);
  const factor = C !== null && id !== null && ref40 ? cfOf(C) * Math.pow(id / ref40, 4.87) : null;

  const fit: AccDetalleFila[] = FIT_INFO.map(({ cod, nombre }, i) => {
    const n = num(fila[cod]) ?? 0;
    const base = leqArr?.[i] ?? null;
    const unit = base !== null && factor !== null ? base * factor : null;
    return { cod, nombre, n, unit, subtotal: unit !== null ? n * unit : null };
  });

  const counts = new Map<string, number>();
  parseEsp(fila.esp).forEach(({ n, cod, bad }) => {
    if (!bad) counts.set(cod, n);
  });
  const vistos = new Set<string>();
  const esp: AccDetalleFila[] = [];
  let espSuma = 0;
  let dpTotal = 0;
  (cat || ESP_DEF()).forEach((it) => {
    const cod = String(it.cod).toUpperCase();
    if (!cod || vistos.has(cod)) return;
    vistos.add(cod);
    const n = counts.get(cod) ?? 0;
    const v = num(it.valor) || 0;
    const nombre = ESP_CORTOS[cod] || it.nombre || cod;
    if (it.modo === 'dp') {
      dpTotal += n * v;
      esp.push({ cod, nombre, n, unit: v, subtotal: n * v, esDp: true });
    } else {
      const unit = it.modo === 'Leq' ? v : id !== null ? (v * id) / 1000 : null;
      if (unit !== null) espSuma += n * unit;
      esp.push({ cod, nombre, n, unit, subtotal: unit !== null ? n * unit : null });
    }
  });

  const leqOtros = num(fila.leqOtros) ?? 0;
  const fitSuma = fit.reduce(
    (s, f) => s + f.n * (leqArr?.[FIT_INFO.findIndex((x) => x.cod === f.cod)] ?? 0),
    0,
  );
  return {
    fit,
    esp,
    total: factor !== null ? fitSuma * factor + espSuma + leqOtros : null,
    dpTotal,
    dn,
    idMm: id,
    C,
    mat,
    factor,
    leqOtros,
  };
}

/** Reconstruye el texto `esp` («VA+2DF») desde conteos por código del catálogo, conservando
 *  los tokens sin catálogo que ya trajera la fila. */
export function espDesdeConteos(conteos: Record<string, number>, espActual = ''): string {
  const partes: string[] = [];
  for (const [cod, n] of Object.entries(conteos)) {
    if (n > 0) partes.push(`${n > 1 ? n : ''}${cod.toUpperCase()}`);
  }
  parseEsp(espActual).forEach(({ cod, bad }) => {
    if (bad) partes.push(cod);
  });
  return partes.join('+');
}
