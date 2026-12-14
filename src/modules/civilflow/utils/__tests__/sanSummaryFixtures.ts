type TablaAccesorios = { headers: string[]; rows: unknown[][] };

/** Cuenta de un accesorio en la fila de un diámetro de la tabla de accesorios (0 si falta la columna o la fila). Ej: rowCount(table!, '2"', 'Codo medio 90°') -> 1 */
export function rowCount(table: TablaAccesorios, diam: string, nombre: string) {
  const idx = table.headers.indexOf(nombre);
  if (idx < 0) return 0;
  const row = table.rows.find((r) => String(r[0]) === diam);
  return row ? Number(row[idx] || 0) : 0;
}
