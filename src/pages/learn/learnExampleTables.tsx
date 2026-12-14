/** Pinta una tabla editorial de solo texto (encabezados + filas) para los artículos de aprender.
 *  Así las páginas comparten la estructura y cada una pasa sus propios encabezados y filas.
 *  Ej: <LearnTable columns={['Dato']} rows={[['1']]} /> */
export function LearnTable({
  columns,
  rows,
}: {
  columns: readonly string[];
  rows: readonly (readonly string[])[];
}) {
  return (
    <table>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.join('|')}>
            {row.map((cell) => (
              <td key={cell}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Filas del Caso 1 (la pendiente) publicadas igual en Manning y en fuerza tractiva. */
export const slopeExampleRows = [
  ['S = 1%', '0.40', '0.68', '0.22', 'O.K.'],
  ['S = 0.4%', '0.51', '0.49', '0.10', 'NO CUMPLE'],
] as const;

/** Filas del Caso 2 (el diámetro) publicadas igual en Manning y en fuerza tractiva. */
export const diameterExampleRows = [
  ['4" (100 mm)', '0.34', '0.43', '0.10', 'NO CUMPLE'],
  ['6" (150 mm)', '0.21', '0.41', '0.09', 'NO CUMPLE'],
] as const;
