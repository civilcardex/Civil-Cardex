// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act } from 'react';
import { renderEnJsdom } from '../../../../../test/render.tsx';
import EPInputPage from '../EPInputPage.tsx';
import { EP_DEFAULTS, type EPData } from '../EPShared';
import { EP_UNIDADES, type EpUn } from '../epUnidades.ts';

/** Monta la página de entrada del ep (Equipo de Presión) capturando las escrituras. */
async function montar(ep: EPData) {
  const escrituras: Array<[string, string]> = [];
  const unidades: EpUn[] = [];
  const updEP = (field: keyof EPData, val: EPData[keyof EPData]): void => {
    escrituras.push([field, String(val)]);
  };
  const r = await renderEnJsdom(
    <EPInputPage ep={ep} updEP={updEP} unidad="mca" setUnidad={(u) => unidades.push(u)} />,
  );
  return { ...r, escrituras, unidades };
}

describe('EPInputPage (extracción por bloques)', () => {
  it('en modo red muestra las 4 tarjetas, la acometida y el resumen de bombas, sin botón Cisterna', async () => {
    const r = await montar({ ...EP_DEFAULTS });
    try {
      const texto = r.container.textContent ?? '';
      for (const titulo of [
        '1. Caudales de diseño',
        '2. Pérdidas de carga',
        '3. Presiones y cotas',
        '4. Configuración de bombas',
        'Presión acometida',
        'Total: 3 bombas',
      ]) {
        expect(texto).toContain(titulo);
      }
      const botones = [...r.container.querySelectorAll('button')].map((b) => b.textContent?.trim());
      expect(botones).not.toContain('Cisterna');
    } finally {
      await r.unmount();
    }
  });

  it('en modo cisterna oculta la acometida y muestra el botón Cisterna', async () => {
    const r = await montar({ ...EP_DEFAULTS, modo: 'cisterna' });
    try {
      const texto = r.container.textContent ?? '';
      expect(texto).not.toContain('Presión acometida');
      const botones = [...r.container.querySelectorAll('button')].map((b) => b.textContent?.trim());
      expect(botones).toContain('Cisterna');
    } finally {
      await r.unmount();
    }
  });

  it('la barra superior cambia el modo y la unidad activa', async () => {
    const r = await montar({ ...EP_DEFAULTS });
    try {
      const btnCisterna = r.container.querySelector<HTMLButtonElement>('[data-modo="cisterna"]')!;
      await act(async () => btnCisterna.click());
      expect(r.escrituras).toContainEqual(['modo', 'cisterna']);

      const btnUnidad = r.container.querySelectorAll<HTMLButtonElement>('.ep-un-seg button')[1]!;
      await act(async () => btnUnidad.click());
      expect(r.unidades).toEqual([EP_UNIDADES[1]]);
    } finally {
      await r.unmount();
    }
  });
});
