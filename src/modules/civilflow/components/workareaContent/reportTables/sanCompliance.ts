/** Cumplimiento de la red san (Sanitaria) para el resumen del Informe: filas con dato
 *  hidráulico y chips de fallo (tramos fuera de rango + filas 'No cumple' de la tabla de
 *  bajantes aguas negras/vent). Ej: BAN1 con velocidad 5 m/s → fallosSanLabs incluye 'BAN1-P2'. */
import { useMemo } from 'react';
import type { MemoriaTable } from '../../../utils/exportReportFinal.ts';
import type { PerfNormas } from '../../../constants/countryStandards';
import type { SanRow } from '../../../utils/sanitaryRows.ts';
import { etiq, filaEnRangoSanLl, filaFalla } from './complianceShared.ts';

/** Número con coma decimal y 2 decimales (para el motivo legible del chip). */
const n2 = (x: number): string => (Number.isFinite(x) ? x.toFixed(2).replace('.', ',') : '—');

/** Motivo concreto por el que una fila san incumple (misma regla que el chequeo, con valores).
 *  Ej: 'V 0,51 < mín 0,60 · y/D 0,82 > 0,80'. */
const motivoSan = (r: SanRow, perfil: PerfNormas): string => {
  const m: string[] = [];
  if (r.Vreal < perfil.san.vMin) m.push(`V ${n2(r.Vreal)} < mín ${n2(perfil.san.vMin)}`);
  else if (r.Vreal > perfil.san.vMax) m.push(`V ${n2(r.Vreal)} > máx ${n2(perfil.san.vMax)}`);
  if (!(r.DintMm > 0)) m.push('sin Ø interior');
  const yd = r.DintMm > 0 ? Math.max(r.Yc, r.Yn) / r.DintMm : NaN;
  if (Number.isFinite(yd) && yd > perfil.san.ydMax)
    m.push(`y/D ${n2(yd)} > ${n2(perfil.san.ydMax)}`);
  if (r.qqo > 1) m.push(`Q/Qo ${n2(r.qqo)} > 1`);
  if (r.chequeoV === 'NO CUMPLE') m.push('velocidad');
  if (r.chequeoYn === 'NO CUMPLE') m.push('tirante');
  if (r.chequeoFT === 'NO CUMPLE') m.push('fuerza tractiva');
  return m.join(' · ');
};

/** Fallos de la tabla de bajantes aguas negras/vent con su causa: Ø calculado vs propuesto.
 *  Ej: 'Baj/vent RS1-P2 · Ø calc 4,00" > prop 3,00"'. */
const fallosBajVent = (tbl: MemoriaTable | null): string[] => {
  if (!tbl) return [];
  const idxCh = tbl.headers.findIndex((h) => /chequeo/i.test(String(h)));
  if (idxCh < 0) return [];
  const idxCalc = tbl.headers.findIndex((h) => /^d calc/i.test(String(h)));
  const idxProp = tbl.headers.findIndex((h) => /^d propuesto/i.test(String(h)));
  const out: string[] = [];
  for (const row of tbl.rows) {
    if (!/^no cumple$/i.test(String(row[idxCh] ?? '').trim())) continue;
    const id = String(row[0] ?? '—');
    const piso = String(row[1] ?? '');
    const calc = idxCalc >= 0 ? String(row[idxCalc] ?? '—') : '—';
    const prop = idxProp >= 0 ? String(row[idxProp] ?? '—') : '—';
    out.push(`Baj/vent ${id}-${piso} · Ø calc ${calc} vs prop ${prop}`);
  }
  return out;
};

/** Fallos y estado de la red san; lo consumen el candado de descarga (allOk) y la fila
 *  SANITARIA del resumen. */
export function useSanCumple(args: {
  sanRowsCalc: SanRow[] | null;
  bajVentSanTable: MemoriaTable | null;
  perfil: PerfNormas;
}) {
  const { sanRowsCalc, bajVentSanTable, perfil } = args;
  // Filas CON dato hidráulico (Vreal>0 ⇒ hubo Q, pendiente, Manning y diámetro): los flags
  // v_real de la página ya no intervienen en el gate ni en el semáforo.
  const conDatosSan = (sanRowsCalc ?? []).filter((r) => r.Vreal > 0);
  // SAN: rango (V/Yn/D, q/Q0) + chequeos de la tabla (velocidad, tiro Yn, fuerza tractiva).
  // Las filas de computeSanRows ya excluyen tributarios y bajantes.
  const fallosSan = useMemo(
    () => [
      ...conDatosSan
        .filter((r) => !filaEnRangoSanLl(r, perfil))
        .map((r) => ({ id: r.id, piso: r.piso, motivo: motivoSan(r, perfil) })),
      ...(sanRowsCalc ?? [])
        .filter(filaFalla)
        .map((r) => ({ id: r.id, piso: r.piso, motivo: motivoSan(r, perfil) })),
    ],
    [conDatosSan, sanRowsCalc, perfil],
  );
  /** Chips SAN (Sanitaria) = fallos de tramos + filas 'No cumple' de la tabla de bajantes
   *  aguas negras/vent (Ventilacion), cada uno con su causa para el modal de detalle.
   *  Se calcula una vez y lo usan tanto el candado de descargas (allOk) como la fila SAN. */
  const fallosSanLabs = useMemo(() => {
    const vista = new Set<string>();
    const out: string[] = [];
    for (const t of fallosSan) {
      const et = etiq(t.id, t.piso);
      if (vista.has(et)) continue;
      vista.add(et);
      out.push(t.motivo ? `${et} · ${t.motivo}` : et);
    }
    return [...out, ...fallosBajVent(bajVentSanTable)];
  }, [fallosSan, bajVentSanTable]);
  return { conDatosSan, fallosSanLabs };
}
