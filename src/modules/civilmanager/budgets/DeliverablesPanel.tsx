import { useMemo } from 'react';
import { useCivilManager } from '../context.tsx';
import { loadJspdf, loadXlsx } from '../../../utils/exportLoaders.ts';
import { filaSegura, sanitizarCelda } from '../excelSafe.ts';
import {
  calcItemValue,
  calcMapParaPres,
  calcResumenPresupuesto,
  esCapituloFinal,
  fmt,
  fmtMoneda,
} from '../calc.ts';
import { showToast } from '../shared/Toast.tsx';
import { ActionIcon } from '../shared/icons.tsx';
import type { ApuCalculado, CivilManagerConfig, Presupuesto, PresupuestoItem } from '../types.ts';

interface Props {
  pres: Presupuesto;
}

/** Filas de UN presupuesto para exportar: capítulo sale solo con código y descripción (sin valores); el ítem real lleva Vr. Unitario y Vr. Total desde calcItemValue (AIU (Administración, Imprevistos, Utilidad) incluido). */
function buildItemRows(
  items: PresupuestoItem[],
  apuCalcMap: Map<string, ApuCalculado>,
  aiu: Presupuesto['aiu_override'],
  config: CivilManagerConfig,
): (string | number)[][] {
  return items.map((it) => {
    if (esCapituloFinal(it)) return [it.num_item, it.descripcion, '', '', '', ''];
    const calc = calcItemValue(it, apuCalcMap.get(it.apu_id), aiu, config);
    return [it.num_item, it.descripcion, it.unidad, it.cantidad, calc.vrUnitario, calc.valorTotal];
  });
}

/** Sub-pestaña 'Entregables' del presupuesto: export de los ítems (con su valor AIU (Administración, Imprevistos, Utilidad) calculado) a Excel y PDF para el cliente. */
export function EntregablesPanel({ pres }: Props) {
  const { state, apuCalcMap } = useCivilManager();
  // Cerrado → snaps congeladas; borrador/en revisión → catálogos vivos.
  const mapa = useMemo(() => calcMapParaPres(pres, state, apuCalcMap), [pres, state, apuCalcMap]);

  /** Excel del presupuesto completo: ítems con Vr. Unitario/Total (AIU (Administración, Imprevistos, Utilidad)) y el resumen costo directo → valor total, con toda celda de texto sanitizada. */
  async function exportExcelPresupuesto() {
    const XLSX = await loadXlsx();
    const rows = buildItemRows(pres.items, mapa, pres.aiu_override, state.config);
    const resumen = calcResumenPresupuesto(pres.items, mapa, pres.aiu_override, state.config);
    const ws = XLSX.utils.aoa_to_sheet([
      [sanitizarCelda(pres.nombre)],
      [sanitizarCelda(`Código: ${pres.codigo}`), sanitizarCelda(`Entidad: ${pres.entidad}`)],
      [
        sanitizarCelda(`País: ${state.config.pais}`),
        sanitizarCelda(`Moneda: ${state.config.moneda}`),
      ],
      [],
      ['Ítem', 'Descripción', 'Unidad', 'Cantidad', 'Vr. Unitario', 'Vr. Total'],
      ...rows.map(filaSegura),
      [],
      ['', '', '', '', 'COSTO DIRECTO', resumen.costoDirecto],
      ['', '', '', '', 'ADMINISTRACIÓN', resumen.administracion],
      ['', '', '', '', 'IMPREVISTOS', resumen.imprevistos],
      ['', '', '', '', 'UTILIDAD', resumen.utilidad],
      ['', '', '', '', 'IVA UTILIDAD', resumen.ivaUtilidad],
      ['', '', '', '', 'VALOR TOTAL', resumen.valorTotal],
    ]);
    ws['!cols'] = [{ wch: 10 }, { wch: 40 }, { wch: 10 }, { wch: 12 }, { wch: 16 }, { wch: 16 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Presupuesto');
    XLSX.writeFile(wb, `presupuesto_${pres.codigo}.xlsx`);
    showToast('Excel exportado correctamente', { type: 'ok' });
  }

  async function exportExcelPrecios() {
    const XLSX = await loadXlsx();
    const rows = state.apus.map((a) => {
      const c = mapa.get(a.id);
      return [a.codigo, a.nombre, a.unidad, c?.totalDirecto ?? 0];
    });
    const ws = XLSX.utils.aoa_to_sheet([
      ['Listado de Precios Unitarios'],
      [],
      ['Código', 'Descripción', 'Unidad', 'Vr. Unitario'],
      ...rows.map(filaSegura),
    ]);
    ws['!cols'] = [{ wch: 12 }, { wch: 40 }, { wch: 10 }, { wch: 16 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Precios');
    XLSX.writeFile(wb, `precios_${pres.codigo}.xlsx`);
    showToast('Excel exportado correctamente', { type: 'ok' });
  }

  /** PDF (horizontal, carta) de la ficha del presupuesto: cabecera, tabla de ítems con números vía fmt y el VALOR TOTAL con fmtMoneda al pie. */
  async function exportPdfFicha() {
    const { jsPDF, autoTable } = await loadJspdf();
    const doc = new jsPDF({ orientation: 'landscape', format: 'letter' });
    const resumen = calcResumenPresupuesto(pres.items, mapa, pres.aiu_override, state.config);
    doc.setFontSize(13);
    doc.text(pres.nombre, 14, 16);
    doc.setFontSize(9);
    function line(label: string, val: string, y: number) {
      doc.text(`${label}: ${val}`, 14, y);
    }
    line('Código', pres.codigo, 24);
    line('Entidad', pres.entidad || '—', 30);
    line('Contrato', pres.contrato || '—', 36);

    const rows = buildItemRows(pres.items, mapa, pres.aiu_override, state.config);
    autoTable(doc, {
      startY: 42,
      head: [['Ítem', 'Descripción', 'Unidad', 'Cantidad', 'Vr. Unitario', 'Vr. Total']],
      body: rows.map((r) => r.map((c) => (typeof c === 'number' ? fmt(c) : c))),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [26, 36, 56] },
      foot: [['', '', '', '', 'VALOR TOTAL', fmtMoneda(resumen.valorTotal)]],
    });
    doc.save(`ficha_${pres.codigo}.pdf`);
    showToast('PDF exportado correctamente', { type: 'ok' });
  }

  return (
    <div className="cm-xl-wrap cm-panel-stack">
      <button type="button" className="cm-btn cm-btn-warn" onClick={exportExcelPresupuesto}>
        <ActionIcon name="download" label="" /> Excel — Presupuesto detallado
      </button>
      <button type="button" className="cm-btn cm-btn-warn" onClick={exportExcelPrecios}>
        <ActionIcon name="download" label="" /> Excel — Listado de precios (APU)
      </button>
      <button type="button" className="cm-btn cm-btn-warn" onClick={exportPdfFicha}>
        <ActionIcon name="picture_as_pdf" label="" /> PDF — Ficha técnica
      </button>
    </div>
  );
}
