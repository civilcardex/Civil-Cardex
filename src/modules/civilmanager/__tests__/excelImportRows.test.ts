import { describe, expect, it } from 'vitest';
import { prepararFilasImport } from '../excelImportRows.ts';

// Caracterización de la preparación de la matriz que vivía inline en doImportSelect:
// encabezado ≥60 % coincidente en las primeras 5 filas, parseRow por fila y descarte
// de filas sin primera celda válida (el hook solo muestra toasts y la vista previa).
const HEADERS = ['Código', 'Nombre', 'Unidad'];
const identidad = (r: (string | number)[]) => r;

describe('prepararFilasImport', () => {
  it('encabezado en la primera fila: parsea y conserva las filas con código', () => {
    const r = prepararFilasImport(
      [
        ['Código', 'Nombre', 'Unidad'],
        ['IN-001', 'Cemento', 'und'],
        ['IN-002', 'Arena', 'm³'],
      ],
      HEADERS,
      identidad,
    );
    expect(r).toEqual({
      ok: true,
      validRows: [
        ['IN-001', 'Cemento', 'und'],
        ['IN-002', 'Arena', 'm³'],
      ],
      omitidas: 0,
    });
  });

  it('ignora mayúsculas y espacios del encabezado y puede estar tras filas de título', () => {
    const r = prepararFilasImport(
      [
        ['Presupuesto de obra', '', ''],
        [' código ', 'NOMBRE', 'unidad'],
        ['IN-001', 'Cemento', 'und'],
      ],
      HEADERS,
      identidad,
    );
    expect(r.ok && r.validRows).toEqual([['IN-001', 'Cemento', 'und']]);
  });

  it('umbral 60%: con 5 cabeceras hacen falta 3 coincidencias', () => {
    const cinco = ['A', 'B', 'C', 'D', 'E'];
    const dos = prepararFilasImport(
      [
        ['A', 'B', 'x', 'y', 'z'],
        ['1', '2', '3', '4', '5'],
      ],
      cinco,
      identidad,
    );
    expect(dos).toEqual({ ok: false, motivo: 'sin-encabezado' });
    const tres = prepararFilasImport(
      [
        ['A', 'B', 'C', 'y', 'z'],
        ['1', '2', '3', '4', '5'],
      ],
      cinco,
      identidad,
    );
    expect(tres.ok).toBe(true);
  });

  it('sin encabezado coincidente en las primeras 5 filas → sin-encabezado', () => {
    const r = prepararFilasImport(
      [
        ['x', 'y', 'z'],
        ['x', 'y', 'z'],
        ['x', 'y', 'z'],
        ['x', 'y', 'z'],
        ['x', 'y', 'z'],
        ['Código', 'Nombre', 'Unidad'],
        ['IN-001', 'Cemento', 'und'],
      ],
      HEADERS,
      identidad,
    );
    expect(r).toEqual({ ok: false, motivo: 'sin-encabezado' });
  });

  it('descarta filas sin primera celda válida y cuenta las omitidas', () => {
    const r = prepararFilasImport(
      [
        ['Código', 'Nombre', 'Unidad'],
        ['IN-001', 'Cemento', 'und'],
        ['', 'sin código', 'und'],
        ['   ', 'espacios', 'und'],
        [0, 'cero numérico', 'und'],
      ],
      HEADERS,
      identidad,
    );
    expect(r).toEqual({
      ok: true,
      validRows: [['IN-001', 'Cemento', 'und']],
      omitidas: 3,
    });
  });

  it('todas las filas inválidas → sin-datos-validos', () => {
    const r = prepararFilasImport(
      [
        ['Código', 'Nombre', 'Unidad'],
        ['', 'a', 'und'],
        ['', 'b', 'und'],
      ],
      HEADERS,
      identidad,
    );
    expect(r).toEqual({ ok: false, motivo: 'sin-datos-validos' });
  });

  it('aplica parseRow antes de filtrar (el filtro ve la fila ya normalizada)', () => {
    const recorta = (row: (string | number)[]) => [
      String(row[0] ?? '').trim(),
      String(row[1] ?? '').trim(),
    ];
    const r = prepararFilasImport(
      [
        ['Código', 'Nombre', 'Unidad'],
        [' IN-001 ', ' Cemento ', 'und'],
      ],
      HEADERS,
      recorta,
    );
    expect(r).toEqual({ ok: true, validRows: [['IN-001', 'Cemento']], omitidas: 0 });
  });
});
