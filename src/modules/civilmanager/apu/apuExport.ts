import {
  cargoJornal,
  eqSubtotal,
  fmt,
  insCostoU,
  insSubtotal,
  moSubtotal,
  transSubtotal,
} from '../calc.ts';
import { sanitizarCelda } from '../excelSafe.ts';
import { showToast } from '../shared/Toast.tsx';
import { loadJspdf, loadXlsx } from '../../../utils/exportLoaders.ts';
import type { Apu, ApuCalculado, CargoCalculado, Equipo, Insumo } from '../types.ts';

interface ExportCtx {
  cargosCalc: CargoCalculado[];
  equipos: Equipo[];
  insumos: Insumo[];
  usarFP: boolean;
  esHora: boolean;
  apuCalcMap: Map<string, ApuCalculado>;
  abMap: Map<string, ApuCalculado>;
}

/** Arma las filas A–D (mano de obra, equipo, insumos, transporte) de UN APU reutilizando los subtotales de calc.ts, para que Excel y PDF cuadren con el costo_unitario en pantalla. Ej: un insumo con desperdicio 5 % sale con consumo × 1.05 ya aplicado. */
function buildRows(apu: Apu, ctx: ExportCtx): (string | number)[][] {
  const cargoMap = new Map(ctx.cargosCalc.map((c) => [c.id, c]));
  const eqMap = new Map(ctx.equipos.map((e) => [e.id, e]));
  const insMap = new Map(ctx.insumos.map((x) => [x.id, x]));
  const abMap = ctx.abMap;
  const rows: (string | number)[][] = [];
  rows.push(['A. MANO DE OBRA', '', '', '', '']);
  rows.push(['Cargo', 'Cant. Personas', 'Rendimiento', 'Jornal', 'Subtotal']);
  for (const r of apu.recursos_mo) {
    const cargo = cargoMap.get(r.cargo_id);
    const jornal = cargoJornal(cargo, ctx.usarFP, ctx.esHora);
    rows.push([
      cargo?.descripcion ?? '',
      r.cant_personas,
      r.rendimiento,
      jornal,
      moSubtotal(jornal, r),
    ]);
  }
  rows.push(['B. EQUIPO', '', '', '', '']);
  rows.push(['Equipo', 'Rendimiento', '', 'Costo/Hora', 'Subtotal']);
  for (const r of apu.recursos_eq) {
    const eq = eqMap.get(r.equipo_id);
    const costoHora = eq?.costo_hora ?? 0;
    rows.push([eq?.nombre ?? '', r.rendimiento, '', costoHora, eqSubtotal(costoHora, r)]);
  }
  rows.push(['C. INSUMOS', '', '', '', '']);
  rows.push(['Insumo', 'Consumo', 'Desperdicio %', 'Costo Unit.', 'Subtotal']);
  for (const r of apu.recursos_ins) {
    const ins = insMap.get(r.insumo_id);
    rows.push([
      ins?.nombre ?? '',
      r.consumo,
      r.desperdicios_pct,
      insCostoU(ins, abMap),
      insSubtotal(ins, abMap, r),
    ]);
  }
  rows.push(['D. TRANSPORTE', '', '', '', '']);
  rows.push(['Unidad', 'Tarifa', 'Distancia km', '', 'Subtotal']);
  for (const r of apu.recursos_transporte) {
    rows.push([r.unidad, r.tarifa, r.distancia_km, '', transSubtotal(r)]);
  }
  const calc = ctx.apuCalcMap.get(apu.id);
  rows.push(['', '', '', '', '']);
  rows.push(['COSTO UNITARIO TOTAL', '', '', '', calc?.totalDirecto ?? 0]);
  return rows;
}

/** Sanitiza una fila completa para el aoa_to_sheet (inyección de fórmulas, CWE-1236). */
function filaExcel(fila: (string | number)[]): (string | number)[] {
  return fila.map(sanitizarCelda);
}

/** Exporta un APU (Análisis de Precios Unitarios) a .xlsx con sus 4 secciones (MO, equipo, insumos, transporte) y el costo total. Ej: exportApuExcel(apuExcavacion) -> apu_APU-001.xlsx. */
export async function exportApuExcel(apu: Apu, ctx: ExportCtx): Promise<void> {
  const XLSX = await loadXlsx();
  const rows = buildRows(apu, ctx);
  // sanitizarCelda en TODO lo que viene del usuario (código/nombre del APU, descripciones
  // de cargos, nombres de equipos/insumos): un `=WEBSERVICE(...)` como nombre se ejecutaba
  // al abrir el Excel (CWE-1236).
  const ws = XLSX.utils.aoa_to_sheet([
    filaExcel([`APU ${apu.codigo} — ${apu.nombre}`]),
    filaExcel([`Unidad: ${apu.unidad}`]),
    [],
    ...rows.map(filaExcel),
  ]);
  ws['!cols'] = [{ wch: 30 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 16 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'APU');
  XLSX.writeFile(wb, `apu_${apu.codigo}.xlsx`);
  showToast('Excel exportado correctamente', { type: 'ok' });
}

/** Misma hoja del APU en PDF (carta vertical) vía jsPDF + autoTable, con números formateados con separador de miles. */
export async function exportApuPdf(apu: Apu, ctx: ExportCtx): Promise<void> {
  const { jsPDF, autoTable } = await loadJspdf();
  const doc = new jsPDF({ orientation: 'portrait', format: 'letter' });
  doc.setFontSize(12);
  doc.text(`APU ${apu.codigo} — ${apu.nombre}`, 14, 16);
  doc.setFontSize(9);
  doc.text(`Unidad: ${apu.unidad}`, 14, 22);
  const rows = buildRows(apu, ctx);
  autoTable(doc, {
    startY: 28,
    head: [['Recurso', 'Cant./Rend.', 'Desp./Dist.', 'Costo Unit.', 'Subtotal']],
    body: rows.map((r) => r.map((c) => (typeof c === 'number' ? fmt(c) : c))),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [26, 36, 56] },
  });
  doc.save(`apu_${apu.codigo}.pdf`);
  showToast('PDF exportado correctamente', { type: 'ok' });
}
