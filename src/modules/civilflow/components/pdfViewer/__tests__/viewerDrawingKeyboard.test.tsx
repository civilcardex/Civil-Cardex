// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderEnJsdom } from '../../../../../test/render.tsx';
import { ViewerDrawingActions } from '../ViewerDrawingActions.tsx';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';

/* La franja de trazado ya NO ofrece entrada por coordenadas (retirada a pedido del usuario):
   solo Terminar / Cancelar / Opciones y, en escritorio, Deshacer y Guardar. */
describe('acciones de trazado del ramal', () => {
  it('no ofrece entrada por coordenadas ni «Añadir punto»', async () => {
    const pts = [[100, 120]];
    const finishRamal = vi.fn();
    const engine = { activeRamal: { pts }, finishRamal } as unknown as PlanoEngine;
    const { container, unmount, flush } = await renderEnJsdom(
      <ViewerDrawingActions
        engineRef={{ current: engine }}
        drawing
        disabled={false}
        onSave={() => {}}
        onUndo={() => {}}
      />,
    );
    try {
      expect(container.querySelector('input[aria-label="Coordenada X"]')).toBeNull();
      expect(container.querySelector('input[aria-label="Coordenada Y"]')).toBeNull();
      expect(container.querySelector('form')).toBeNull();
      expect(container.textContent).not.toContain('Trazar por coordenadas');
      expect(
        Array.from(container.querySelectorAll('button')).some(
          (b) => b.textContent === 'Añadir punto',
        ),
      ).toBe(false);
    } finally {
      await unmount();
      await flush();
    }
  });

  it('Terminar sigue exigiendo dos puntos y anuncia el resultado real del motor', async () => {
    const pts = [[100, 120]];
    const finishRamal = vi.fn(() => true);
    const engine = { activeRamal: { pts }, finishRamal } as unknown as PlanoEngine;
    const { container, unmount, flush } = await renderEnJsdom(
      <ViewerDrawingActions
        engineRef={{ current: engine }}
        drawing
        disabled={false}
        onSave={() => {}}
        onUndo={() => {}}
      />,
    );
    try {
      const terminar = Array.from(container.querySelectorAll('button')).find(
        (button) => button.textContent === 'Terminar',
      )!;
      terminar.click();
      await flush();
      expect(finishRamal).not.toHaveBeenCalled();
      expect(container.querySelector('output')?.textContent).toBe('');

      pts.push([300, 120]);
      terminar.click();
      await flush();
      expect(finishRamal).toHaveBeenCalledOnce();
      expect(container.querySelector('output')?.textContent).toContain('Trazado finalizado');
    } finally {
      await unmount();
      await flush();
    }
  });

  it('H-06: si el motor rechaza el trazado, el anuncio NO dice que se finalizó', async () => {
    const finishRamal = vi.fn(() => false);
    const engine = {
      activeRamal: {
        pts: [
          [100, 120],
          [300, 120],
        ],
      },
      finishRamal,
    } as unknown as PlanoEngine;
    const { container, unmount, flush } = await renderEnJsdom(
      <ViewerDrawingActions
        engineRef={{ current: engine }}
        drawing
        disabled={false}
        onSave={() => {}}
        onUndo={() => {}}
      />,
    );
    try {
      const terminar = Array.from(container.querySelectorAll('button')).find(
        (button) => button.textContent === 'Terminar',
      )!;
      terminar.click();
      await flush();
      const anuncio = container.querySelector('output')?.textContent ?? '';
      expect(anuncio).not.toContain('Trazado finalizado');
      expect(anuncio).toContain('no se pudo finalizar');
    } finally {
      await unmount();
      await flush();
    }
  });
});
