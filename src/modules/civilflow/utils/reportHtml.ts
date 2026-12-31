/**
 * Memoria de cálculo en HTML autocontenido (una sección por tabla): el complemento del
 * Excel/Word/PDF existentes para vista previa e impresión desde el navegador.
 * Ej: memoriaHtml('Memoria RCI', [tablaResumen, tablaVerificaciones]).
 */
import type { MemoriaTable } from './reportExportShared.ts';

/** Escapa texto para que un nombre de piso o accesorio no se interprete como HTML. */
const esc = (s: unknown): string =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Documento HTML completo (sin dependencias) con una tabla por sección. `borrador` marca el
 *  documento (aviso + marca de agua, también al imprimir) cuando hay bloqueos: no es la memoria
 *  final. Ej: memoriaHtml('RCI', tablas, { borrador: true }). */
export function memoriaHtml(
  titulo: string,
  tablas: MemoriaTable[],
  opts?: { borrador?: boolean },
): string {
  const secciones = tablas
    .map((t) => {
      const tabla = t.rows.length
        ? `<table><thead><tr>${t.headers
            .map((h) => `<th>${esc(h)}</th>`)
            .join('')}</tr></thead><tbody>${t.rows
            .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`)
            .join('')}</tbody></table>`
        : '<p>Sin datos.</p>';
      return `<section><h2>${esc(t.title)}</h2>${tabla}</section>`;
    })
    .join('\n');
  const aviso = opts?.borrador
    ? '<div class="marca-borrador" aria-hidden="true">BORRADOR</div><p class="aviso-borrador">BORRADOR · NO VALIDADO — hay verificaciones pendientes o incumplidas; no es una memoria final.</p>'
    : '';
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(
    titulo,
  )}</title><style>
body{font:13px/1.45 system-ui,sans-serif;color:#1b1f24;margin:24px}
h1{font-size:20px}h2{font-size:15px;margin:18px 0 6px}
table{border-collapse:collapse;width:100%;margin-bottom:8px}
th,td{border:1px solid #c8cdd3;padding:4px 6px;text-align:left}
th{background:#eef1f4}
section{page-break-inside:avoid}
.aviso-borrador{border:2px solid #dc2626;color:#dc2626;font-weight:700;padding:6px 10px;margin:0 0 12px}
@page{size:A4 landscape;margin:12mm}
@media print{
body{margin:0;font-size:9.5px}
table{table-layout:fixed}
th,td{overflow-wrap:anywhere}
section{page-break-inside:auto}
tr{page-break-inside:avoid}
}
.marca-borrador{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;font-size:72px;font-weight:800;color:rgba(220,38,38,.16);transform:rotate(-30deg);pointer-events:none;z-index:9}
</style></head><body>${aviso}<h1>${esc(titulo)}</h1>${secciones}</body></html>`;
}

/** Snapshot de la vista previa: tablas congeladas + marca de borrador del momento en que se
 *  abrió. Si la validación termina después, el documento viejo conserva su borrador; reabrir
 *  tras recalcular crea un snapshot nuevo con el estado actual. Ej: snapshotPreview(tablas, true). */
export interface SnapshotPreview {
  tablas: MemoriaTable[];
  borrador: boolean;
}

/** Crea el snapshot al abrir la vista previa (`allOk` = validación vigente al abrir). */
export function snapshotPreview(tablas: MemoriaTable[], allOk: boolean): SnapshotPreview {
  return { tablas, borrador: !allOk };
}

/** Título derivado del snapshot: validada o borrador. Ej: tituloPreview(false) -> 'Memorias finales'. */
export function tituloPreview(borrador: boolean): string {
  return borrador ? 'Memorias finales · borrador' : 'Memorias finales';
}
