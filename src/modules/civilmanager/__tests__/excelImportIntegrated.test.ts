// Prueba INTEGRADA del camino de importación Excel: genera libros XLSX reales en memoria,
// los lee con las MISMAS opciones del importador (FormImportPanel.onFileSelect:
// sheetRows = FILAS_TOPE_XLSX + 1), aplica el guard de hoja truncada y pasa la matriz por el
// parser real de filas (prepararFilasImport) con el parseRow de cantidades del presupuesto
// (parseCantidad). Todo es importable de forma pura, no se replica nada.
//
// HALLAZGO REAL (caracterizado, no corregido: src/ de producción no es terreno de esta
// ronda): la fila de ENCABEZADO cuenta para el tope porque sheetRows recorta filas TOTALES
// de la hoja. Con encabezado, el máximo importable son 4.999 filas de datos: 5.000 datos +
// encabezado = 5.001 filas leídas → hojaTruncada → se rechaza sin importar nada.
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { FILAS_TOPE_XLSX, hojaTruncada } from '../excelRowLimit.ts';
import { prepararFilasImport } from '../excelImportRows.ts';
import { parseCantidad } from '../excelImport.tsx';

const HEADERS = ['Código', 'Descripción', 'Unidad', 'Cantidad', 'Precio'];

/** Una fila de datos válida. Ej: filaValida(1) -> ['IT-00001', 'Partida 1', 'und', 2, 1000]. */
function filaValida(n: number): (string | number)[] {
  return [`IT-${String(n).padStart(5, '0')}`, `Partida ${n}`, 'und', (n % 7) + 1, 1000];
}

/** Libro real en memoria con encabezado + filas. */
function libroXlsx(filas: (string | number)[][]): Uint8Array {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([HEADERS, ...filas]), 'Datos');
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
}

/** parseRow del panel de presupuesto: la cantidad pasa por parseCantidad (coma/punto). */
function parseRow(row: (string | number)[]): (string | number)[] {
  return [row[0] ?? '', row[1] ?? '', row[2] ?? '', parseCantidad(row[3]), row[4] ?? 0];
}

interface LecturaImport {
  ref: string;
  truncada: boolean;
  json: (string | number)[][];
  preparado: ReturnType<typeof prepararFilasImport> | null;
}

/** Misma secuencia que el importador real, sin UI: leer recortado → guard !ref → matriz. */
function importar(datos: Uint8Array): LecturaImport {
  const wb = XLSX.read(datos, { type: 'array', sheetRows: FILAS_TOPE_XLSX + 1 });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const ref = String(ws?.['!ref'] ?? '');
  const truncada = hojaTruncada(ref);
  const json = XLSX.utils.sheet_to_json<(string | number)[]>(ws, {
    header: 1,
    defval: '',
    blankrows: false,
  });
  return {
    ref,
    truncada,
    json,
    preparado: truncada ? null : prepararFilasImport(json, HEADERS, parseRow),
  };
}

describe('importación Excel integrada (lectura real + guard de tope + parser de filas)', () => {
  it.each<[number, boolean]>([
    [4_999, false],
    // El encabezado ES una fila de la hoja y sheetRows cuenta filas TOTALES: 5.000 datos
    // + encabezado = 5.001 leídas → truncada (ver cabecera del archivo).
    [5_000, true],
    [5_001, true],
    [10_000, true],
  ])('%i filas de datos → truncada=%s', (filas, truncada) => {
    const r = importar(libroXlsx(Array.from({ length: filas }, (_, i) => filaValida(i + 1))));
    expect(r.truncada).toBe(truncada);
    // Self-DoS: sheetRows corta la lectura; nunca más de tope + 1 filas (encabezado incluido).
    expect(r.json.length).toBeLessThanOrEqual(FILAS_TOPE_XLSX + 1);
    if (truncada) {
      expect(r.ref).toBe(`A1:E${FILAS_TOPE_XLSX + 1}`);
      expect(r.preparado).toBeNull(); // el panel retorna ANTES de tocar estado
      expect(r.json.length - 1).toBeLessThanOrEqual(FILAS_TOPE_XLSX);
    } else {
      expect(r.preparado?.ok).toBe(true);
      expect(r.preparado?.ok && r.preparado.validRows.length).toBe(filas);
      expect(r.preparado?.ok && r.preparado.omitidas).toBe(0);
    }
  });

  it('descarta filas sin primera celda válida (como documenta prepararFilasImport)', () => {
    const r = importar(
      libroXlsx([
        filaValida(1),
        ['', 'sin código', 'und', 1, 100],
        ['   ', 'solo espacios', 'und', 1, 100],
        [0, 'cero numérico', 'und', 1, 100],
        filaValida(2),
      ]),
    );
    expect(r.preparado).toEqual({
      ok: true,
      validRows: [filaValida(1), filaValida(2)],
      omitidas: 3,
    });
  });

  it('cantidades colombianas: 1.234,56 y 1234,56 -> 1234.56 (comportamiento real)', () => {
    const r = importar(
      libroXlsx([
        ['A-1', 'coma decimal', 'und', '1.234,56', 0],
        ['A-2', 'miles con coma', 'und', '1234,56', 0],
        ['A-3', 'punto decimal', 'und', '1.234', 0],
        ['A-4', 'miles con punto', 'und', '1,234', 0],
        ['A-5', 'vacía', 'und', '', 0],
      ]),
    );
    const cantidades = r.preparado?.ok ? r.preparado.validRows.map((f) => f[3]) : [];
    // Sin coma el punto es DECIMAL (1.234 -> 1.234); con coma final de 2 dígitos es decimal.
    expect(cantidades).toEqual([1234.56, 1234.56, 1.234, 1234, 0]);
  });

  it('archivo corrupto: error controlado y los datos existentes no cambian', () => {
    const existentes = ['PRE-1'];
    const proyecto = (datos: Uint8Array) => {
      try {
        const r = importar(datos);
        if (r.preparado?.ok) existentes.push(...r.preparado.validRows.map((f) => String(f[0])));
      } catch {
        // El catch del panel deja el estado intacto (solo pinta el error).
      }
    };
    // Texto basura: SheetJS lo lee como hoja de una celda (NO lanza); el parser de filas
    // lo rechaza por encabezado ausente.
    expect(importar(new TextEncoder().encode('esto no es un xlsx')).preparado).toEqual({
      ok: false,
      motivo: 'sin-encabezado',
    });
    // ZIP falso: SheetJS sí lanza; el panel lo captura y no toca el estado.
    expect(() =>
      importar(new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Array(64).fill(7)])),
    ).toThrow(/Unsupported ZIP/);
    proyecto(new TextEncoder().encode('esto no es un xlsx'));
    proyecto(new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Array(64).fill(7)]));
    expect(existentes).toEqual(['PRE-1']);
  });

  it('dos importaciones consecutivas no se contaminan entre sí', () => {
    const a = importar(libroXlsx([filaValida(1), filaValida(2)]));
    const b = importar(libroXlsx([filaValida(3)]));
    expect(a.preparado?.ok && a.preparado.validRows.map((f) => f[0])).toEqual([
      'IT-00001',
      'IT-00002',
    ]);
    expect(b.preparado?.ok && b.preparado.validRows.map((f) => f[0])).toEqual(['IT-00003']);
    // Una lectura truncada en medio tampoco deja estado: la siguiente importa normal.
    expect(
      importar(libroXlsx(Array.from({ length: 5_001 }, (_, i) => filaValida(i + 1)))).truncada,
    ).toBe(true);
    const despues = importar(libroXlsx([filaValida(7)]));
    expect(despues.preparado?.ok && despues.preparado.validRows.map((f) => f[0])).toEqual([
      'IT-00007',
    ]);
    // Y releer el primero devuelve exactamente lo mismo que la primera vez.
    expect(importar(libroXlsx([filaValida(1), filaValida(2)]))).toEqual(a);
  });
});
