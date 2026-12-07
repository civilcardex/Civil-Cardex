// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { FormularioImportPanel } from '../budgets/FormImportPanel.tsx';
import { renderEnJsdom } from '../../../test/render.tsx';
import type { Presupuesto } from '../types.ts';

// La lectura del Excel es asíncrona y con identidad de selección: se fija aquí que la vista
// previa sale del archivo válido y que los IDs definitivos se asignan al confirmar.

const fakeXlsx = {
  read: () => ({ Sheets: { Hoja1: { '!ref': 'A1:D8' } }, SheetNames: ['Hoja1'] }),
  utils: {
    sheet_to_json: () => [
      ['FORMULARIO DE PRESUPUESTO'],
      ['Item', 'Descripción', 'Unidad', 'Cantidad'],
      [],
      ['1', 'Capítulo general', '', ''],
      ['1.1', 'Excavación', 'm3', '10'],
      ['1.2', 'Relleno', 'm3', '5'],
      ['2', 'Capítulo 2', '', ''],
      ['2.1', 'Concreto', 'm3', '3'],
    ],
  },
};

vi.mock('../../../utils/exportLoaders.ts', () => ({ loadXlsx: async () => fakeXlsx }));

const archivo = (nombre: string): File => {
  const f = new File([new Uint8Array([1, 2, 3])], nombre, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  // jsdom de esta versión no implementa Blob.arrayBuffer en File: se provee el binario.
  Object.defineProperty(f, 'arrayBuffer', {
    configurable: true,
    value: async () => new Uint8Array([1, 2, 3]).buffer,
  });
  return f;
};

async function elegir(container: HTMLElement, file: File): Promise<void> {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

describe('FormularioImportPanel · lectura asíncrona', () => {
  it('publica la vista previa y asigna los IDs definitivos al confirmar', async () => {
    const onUpdate = vi.fn();
    const r = await renderEnJsdom(
      <FormularioImportPanel pres={{ items: [] } as unknown as Presupuesto} onUpdate={onUpdate} />,
    );
    try {
      await elegir(r.container, archivo('formulario.xlsx'));
      await r.flush();
      const confirmar = [...r.container.querySelectorAll('button')].find((b) =>
        b.textContent?.startsWith('Importar '),
      );
      expect(confirmar).toBeTruthy();
      await act(async () => confirmar!.click());
      expect(onUpdate).toHaveBeenCalledTimes(1);
      const items = (onUpdate.mock.calls[0][0] as { items: Array<{ id: string }> }).items;
      expect(items.length).toBeGreaterThan(0);
      for (const item of items) expect(item.id).toMatch(/^[0-9a-f-]{36}$/);
    } finally {
      await r.unmount();
    }
  });

  it('un archivo no Excel muestra el error junto al selector y no publica vista previa', async () => {
    const r = await renderEnJsdom(
      <FormularioImportPanel pres={{ items: [] } as unknown as Presupuesto} onUpdate={() => {}} />,
    );
    try {
      await elegir(r.container, archivo('formulario.txt'));
      expect(r.container.textContent).toContain('Solo se permiten archivos .xlsx o .xls');
      const botones = [...r.container.querySelectorAll('button')];
      expect(botones.some((b) => b.textContent?.startsWith('Importar '))).toBe(false);
      expect(r.container.querySelector('table')).toBeNull();
    } finally {
      await r.unmount();
    }
  });
});
