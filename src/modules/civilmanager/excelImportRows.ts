type Celda = string | number;

/** Resultado de preparar la matriz leída de una hoja antes de mostrar la vista previa. */
export type PreparacionFilasImport =
  | { ok: true; validRows: Celda[][]; omitidas: number }
  | { ok: false; motivo: 'sin-encabezado' | 'sin-datos-validos' };

/** Prepara las filas de la hoja de cálculo para revisarlas antes de importar. Ej: cancelar la vista previa debe
 * dejar el presupuesto como estaba. Localiza el encabezado (≥60 % coincidente, sin importar mayúsculas) entre las
 * primeras 5 filas, aplica parseRow y descarta las filas sin primera celda válida contando cuántas se omitieron. */
export function prepararFilasImport(
  json: Celda[][],
  headers: string[],
  parseRow: (row: Celda[]) => Celda[],
): PreparacionFilasImport {
  let headerRow = -1;
  const threshold = Math.ceil(headers.length * 0.6);
  for (let i = 0; i < Math.min(json.length, 5); i++) {
    const row = json[i];
    let matches = 0;
    for (let h = 0; h < headers.length; h++) {
      if (
        String(row[h] ?? '')
          .trim()
          .toLowerCase() === headers[h].toLowerCase()
      )
        matches++;
    }
    if (matches >= threshold) {
      headerRow = i;
      break;
    }
  }
  if (headerRow < 0) return { ok: false, motivo: 'sin-encabezado' };
  const rows = json.slice(headerRow + 1).map(parseRow);
  const validRows = rows.filter((r) => r?.[0] && String(r[0]).trim());
  if (validRows.length === 0) return { ok: false, motivo: 'sin-datos-validos' };
  return { ok: true, validRows, omitidas: rows.length - validRows.length };
}
