import type { Tramo } from '../context/tramosReducer';
import type { ApsItem } from '../context/ApparatusContext.tsx';
import { AF_UC_IDS, AC_UC_IDS, pisoCorto } from '../constants';
import { calcUCparcial, calcUCacumulado, resolverUcBase } from './componentHelpers.tsx';
import { leerLibrosPresion, udPropiaDe } from './propagation';
import { aparatosKeyOf, tramoKeyOf } from './keys.ts';
import type { MemoriaTable, MemoriaHeaderGroup } from './exportReportFinal.ts';

const TIPO_CFG = {
  af: {
    ucIds: AF_UC_IDS,
    field: 'uc_af' as const,
    title: 'agua fría',
    showTotal: true,
  },
  ac: {
    ucIds: AC_UC_IDS,
    field: 'uc_ac' as const,
    title: 'agua caliente',
    showTotal: false,
  },
};

/**
 * Σ por aparato de la UC (Unidades de Consumo) propia de toda la red: cada aparato cuenta UNA
 * vez, en el tramo que lo sirve (propia = clave − heredada − plegada). Ej: un lavamanos presente
 * en un ramal y en su padre → 2 UC, no 4.
 * @param tramos - tramos de la red; los tributarios también aportan lo suyo.
 * @param AP - aparatos con su UC resuelta.
 * @param libros - libros de propagación (heredados, plegado) leídos una vez.
 * @returns conteo de aparatos por id (sin multiplicar por UC).
 */
export function totalesUcPropios(
  tramos: Tramo[],
  AP: Array<{ id: string }>,
  libros: {
    her: Record<string, Record<string, number>>;
    fold: Record<string, Record<string, number>>;
  },
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of tramos) {
    const k = aparatosKeyOf(t);
    const propia = udPropiaDe(t.fixtures || {}, libros.her[k] || {}, libros.fold[k] || {});
    for (const d of AP) out[d.id] = (out[d.id] || 0) + (propia[d.id] || 0);
  }
  return out;
}

/**
 * Tabla de la memoria "Cálculo de unidades de consumo": UC (Unidades de Consumo, cuántos aparatos
 * sirve un tramo) por tramo de af (Agua Fría) o ac (Agua Caliente) — columnas por aparato con su
 * valor UC, parcial y (af) total acumulado Hunter (método de probabilidad de uso simultáneo).
 * @param tipo 'af' o 'ac'.
 * @param tramos tramos de la red (sin bajantes ni tributarios).
 * @param aps overrides de UC editados por el usuario.
 * @returns la tabla para la memoria; null si no hay tramos.
 */
export function computeUcTable(
  tipo: 'af' | 'ac',
  tramos: Tramo[],
  aps: ApsItem[],
): MemoriaTable | null {
  if (tramos.length === 0) return null;
  const { ucIds, field, title, showTotal } = TIPO_CFG[tipo];

  // Mismo catálogo resuelto que la pantalla (CalcUC) y la red: base de fábrica + overrides.
  const AP = resolverUcBase(ucIds, aps);

  const acumMap = showTotal ? calcUCacumulado(tramos, AP, field) : {};
  const sortedTramos = tramos
    .filter((t) => t.tipo !== 'tributario' && !t.esBajante)
    .toSorted((a, b) => (a.piso || 0) - (b.piso || 0));

  const headers = [
    'Tramo',
    'Nivel',
    'Inicio',
    'Fin',
    ...AP.map((d) => `${d.nombre}\n(${d[field]} UC)`),
    'Parcial',
  ];
  if (showTotal) headers.push('Total', 'Longitud (m)');

  const headerGroups: (string | MemoriaHeaderGroup)[] = [
    'Tramo',
    'Nivel',
    'Inicio',
    'Fin',
    { label: 'Aparatos', span: AP.length },
  ];
  if (showTotal) headerGroups.push({ label: 'Unidades de consumo', span: 2 }, 'Longitud (m)');
  else headerGroups.push('Parcial');

  const rows = sortedTramos.map((t) => {
    const parcial = calcUCparcial(t, AP, field);
    const acum = showTotal ? acumMap[tramoKeyOf(t)] || 0 : 0;
    const ini =
      t.ini && typeof t.ini === 'object'
        ? `${(t.ini as { x: number; y: number }).x},${(t.ini as { x: number; y: number }).y}`
        : t.ini || '—';
    const fin =
      t.fin && typeof t.fin === 'object'
        ? `${(t.fin as { x: number; y: number }).x},${(t.fin as { x: number; y: number }).y}`
        : t.fin || '—';
    const row: (string | number)[] = [
      t.id,
      pisoCorto(t.piso),
      ini,
      fin,
      ...AP.map((d) => t.fixtures?.[d.id] || 0),
      parcial,
    ];
    if (showTotal) {
      const vLh = t.totalL || t.Lh || 0;
      row.push(acum, vLh > 0 ? vLh.toFixed(2) : '—');
    }
    return row;
  });

  // Fila de sumatoria — coincide con el tfoot de la tabla en pantalla: subtotal por aparato
  // "cant × UC", más el total general de UC para toda la red. El conteo descuenta lo heredado/
  // plegado (misma Σ propia que la pantalla), no la suma cruda de fixtures.
  const cantMap = totalesUcPropios(tramos, AP, leerLibrosPresion());
  const totales = AP.map((d) => {
    const cant = cantMap[d.id] || 0;
    const uc = d[field] as number;
    return { cant, uc, subtotal: cant * uc };
  });
  const totalUC = totales.reduce((s, d) => s + d.subtotal, 0);
  const sumRow: (string | number)[] = [
    'Total',
    '',
    '',
    '',
    ...totales.map((d) => `${d.cant} × ${d.uc} UC`),
  ];
  sumRow.push(showTotal ? '' : totalUC);
  if (showTotal) sumRow.push(totalUC, '');
  rows.push(sumRow);

  return { title: `Cálculo de unidades de consumo ${title}`, headerGroups, headers, rows };
}
