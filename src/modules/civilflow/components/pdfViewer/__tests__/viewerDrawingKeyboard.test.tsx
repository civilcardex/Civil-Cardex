// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderEnJsdom } from '../../../../../test/render.tsx';
import { ViewerDrawingActions } from '../ViewerDrawingActions.tsx';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';

/* El motor se mantiene fuera del test: se verifica que la entrada por coordenadas llama al
   MISMO handleLineDown que el ratón (H-07), no un camino paralelo. */
const { handleLineDown } = vi.hoisted(() => ({ handleLineDown: vi.fn() }));
vi.mock('../../../lib/PlanoEngine/lineTool.ts', () => ({ handleLineDown }));

describe('acciones de trazado del ramal', () => {
  it('ofrece coordenadas con teclado y no termina con menos de dos puntos', async () => {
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
      expect(container.textContent).toContain('Trazar por coordenadas');
      const x = container.querySelector('input[aria-label="Coordenada X"]') as HTMLInputElement;
      const y = container.querySelector('input[aria-label="Coordenada Y"]') as HTMLInputElement;
      const anadir = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent === 'Añadir punto',
      )!;
      expect(x).toBeTruthy();
      expect(y).toBeTruthy();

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

      /* Coordenadas con coma decimal pasan al motor en punto y con el mismo handler. */
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      const xx = container.querySelector('input[aria-label="Coordenada X"]') as HTMLInputElement;
      setter?.call(xx, '74,5');
      xx.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
      const yy = container.querySelector('input[aria-label="Coordenada Y"]') as HTMLInputElement;
      setter?.call(yy, '100.5');
      yy.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
      anadir.click();
      await flush();
      expect(handleLineDown).toHaveBeenCalledWith(engine, 74.5, 100.5);
    } finally {
      await unmount();
    }
  });
});
