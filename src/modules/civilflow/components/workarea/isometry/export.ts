import type { RefObject } from 'react';

// ponytail: convención '_' para descargas — sanitizeFileName (utils/formatUtils) CONSERVA
// espacios y elimina los símbolos; para archivos descargados sustituimos por '_' (criterio
// histórico de este export), así que va como wrapper local y no usamos el global.
const nombreArchivoDe = (base: string) => base.replace(/[^a-zA-Z0-9_-]/g, '_');

interface ExportParams {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  size: { w: number; h: number };
  activeNets: Set<string>;
  nets: Array<{ id: string; name: string }>;
  proyNombre: string | undefined;
  rotX: number;
  rotZ: number;
  scaleZ: number;
  zoom: number;
  totals: { ramales: number; bajantes: number; len: string };
}

/** Arma el PDF de la isometría: captura el lienzo como PNG y lo centra en A3 horizontal (jsPDF) conservando la proporción entre márgenes de 14 mm, con cabecera (proyecto/redes activas) y pie (rotaciones en grados, zoom %, totales y fecha es-CO); sin lienzo o con ancho <10 px no hace nada.
 * Ej: lienzo 1600×900 px -> imagen dentro del área útil ~389×218 mm sin deformar. */
export async function exportPdf({
  canvasRef,
  size,
  activeNets,
  nets,
  proyNombre,
  rotX,
  rotZ,
  scaleZ,
  zoom,
  totals,
}: ExportParams) {
  const canvas = canvasRef.current;
  if (!canvas || size.w < 10) return;
  const { jsPDF } = await import('jspdf');
  const dataUrl = canvas.toDataURL('image/png', 1.0);
  const doc = new jsPDF({ orientation: 'landscape', format: 'a3' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  doc.setFontSize(16);
  doc.text('Civil Flow', 15, 15);
  doc.setFontSize(11);
  const netNames = [...activeNets]
    .map((id) => nets.find((n) => n.id === id)?.name)
    .filter(Boolean)
    .join(', ');
  doc.text(`Proyecto: ${proyNombre || '—'}`, 15, 23);
  doc.text(`Redes: ${netNames || '—'}`, 15, 31);

  doc.setDrawColor(180, 180, 180);
  doc.line(14, 35, pageW - 14, 35);

  const margin = 14;
  const usableW = pageW - margin * 2;
  const aspect = canvas.width / canvas.height;
  let imgW = usableW;
  let imgH = usableW / aspect;
  const maxImgH = pageH - 40 - margin;
  if (imgH > maxImgH) {
    imgH = maxImgH;
    imgW = imgH * aspect;
  }
  const imgX = margin + (usableW - imgW) / 2;
  const imgY = 40 + (maxImgH - imgH) / 2;
  doc.addImage(dataUrl, 'PNG', imgX, imgY, imgW, imgH);

  doc.setFontSize(9);
  doc.text(
    `Vista: rotX=${Math.round(rotX)}° rotZ=${Math.round(rotZ)}° scaleZ=${scaleZ.toFixed(1)} zoom=${Math.round(zoom * 100)}%`,
    margin,
    pageH - 8,
  );
  const dateStr = new Date().toLocaleDateString('es-CO');
  doc.text(
    `Tramos: ${totals.ramales} · Bajantes: ${totals.bajantes} · Long: ${totals.len}m`,
    pageW / 2,
    pageH - 8,
    { align: 'center' },
  );
  doc.text(dateStr, pageW - margin, pageH - 8, { align: 'right' });

  doc.save(
    `civilflow_isometria_${nombreArchivoDe(proyNombre || 'proyecto')}_${dateStr.replace(/\//g, '-')}.pdf`,
  );
}

/** Descarga directa del lienzo como PNG (sin pasar por el PDF), con el mismo nombre civilflow_isometria_<proyecto>_<fecha> que exportPdf; sin lienzo o con ancho <10 px no hace nada. */
export function exportPng({
  canvasRef,
  size,
  proyNombre,
}: Pick<ExportParams, 'canvasRef' | 'size' | 'proyNombre'>) {
  const canvas = canvasRef.current;
  if (!canvas || size.w < 10) return;
  const link = document.createElement('a');
  link.download = `civilflow_isometria_${nombreArchivoDe(proyNombre || 'proyecto')}_${new Date().toLocaleDateString('es-CO').replace(/\//g, '-')}.png`;
  link.href = canvas.toDataURL('image/png', 1.0);
  link.click();
}
