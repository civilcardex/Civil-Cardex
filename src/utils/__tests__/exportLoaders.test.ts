import { describe, it, expect } from 'vitest';
import { loadXlsx } from '../exportLoaders.ts';

/**
 * Verifica que el cargador perezoso `loadXlsx()` importe el paquete oficial de SheetJS
 * (xlsx 0.20.3) y preserve los valores en un ciclo completo de escritura y lectura.
 */
describe('exportLoaders · loadXlsx', () => {
  it('importa SheetJS 0.20.3 real y conserva decimales, texto con acentos y fecha serial en roundtrip', async () => {
    const XLSX = await loadXlsx();
    expect(XLSX.version).toBe('0.20.3');

    const textoAcentos = 'Diseño hidráulico — tubería y ñandú (áéíóúü)';
    const fechaSerial = 46023; // 2026-01-01 en sistema serial Excel 1900

    const hoja = XLSX.utils.aoa_to_sheet([
      ['decimal_chico', 'decimal_grande', 'texto', 'fecha'],
      [0.1, 1234.56, textoAcentos, null],
    ]);
    hoja['D2'] = { t: 'n', v: fechaSerial, z: 'yyyy-mm-dd' };

    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Memoria');

    const buffer: unknown = XLSX.write(libro, { bookType: 'xlsx', type: 'buffer' });
    const leido = XLSX.read(buffer, { type: 'buffer', cellNF: true });

    expect(leido.SheetNames).toEqual(['Memoria']);
    const hojaLeida = leido.Sheets['Memoria'];

    expect(hojaLeida['A2']?.v).toBe(0.1);
    expect(hojaLeida['B2']?.v).toBe(1234.56);
    expect(hojaLeida['C2']?.v).toBe(textoAcentos);
    expect(hojaLeida['D2']?.t).toBe('n');
    expect(hojaLeida['D2']?.v).toBe(fechaSerial);
    expect(hojaLeida['D2']?.z).toBe('yyyy-mm-dd');
  });
});
