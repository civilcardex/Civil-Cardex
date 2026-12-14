// @vitest-environment jsdom
import type { ComponentProps } from 'react';
import { expect, it, vi } from 'vitest';
import { renderEnJsdom } from '../../../../../test/render.tsx';
import { makeCanvas } from '../../../lib/PlanoEngine/__tests__/canvasFixture.ts';
import { mkRamal } from '../../../lib/PlanoEngine/__tests__/ramalFixtures.ts';
import PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import { flechaAlInicio } from '../../../lib/PlanoEngine/renderers/rciFlow.ts';
import { ramalToRow, rowToRamal } from '../../../services/storage/planRowMappers.ts';
import { RamalDirectionSection } from '../drawingElementContextMenu/ramalMenuSections.tsx';

it.each([0, 200, null])(
  'invierte la flecha sin cambiar los rociadores, montante en %s',
  async (x) => {
    const eng = new PlanoEngine(document.createElement('div'), null, makeCanvas());
    eng.render = vi.fn();
    const ramal = mkRamal(
      'RRCI7',
      'rci',
      [
        [0, 0],
        [100, 0],
        [200, 0],
      ],
      {
        totalL: 4,
        accesorioInicio: 'rociadorNF#30',
        accMed: { accMed1: 'rociador#31' },
      },
    );
    eng.ramales = [ramal];
    if (x !== null)
      eng.bajantes = [
        { id: 'm1', code: 'MRCI1', net: 'rci', tipo: 'montante', x, y: 0 },
      ] as typeof eng.bajantes;
    const ctx = {
      engineRef: { current: eng },
      setContextMenuState: vi.fn(),
    } as unknown as ComponentProps<typeof RamalDirectionSection>['ctx'];
    const vista = await renderEnJsdom(<RamalDirectionSection ctx={ctx} ramal={ramal} />);
    try {
      const boton = [...vista.container.querySelectorAll('button')].find((b) =>
        b.textContent?.includes('Invertir dirección del flujo'),
      )!;
      const antes = flechaAlInicio(eng, ramal);
      const original = structuredClone(ramal);
      boton.click();
      expect(flechaAlInicio(eng, ramal)).toBe(!antes);
      const guardado = rowToRamal(ramalToRow(1, 'usuario', ramal));
      expect(guardado).toMatchObject({
        pts: original.pts,
        accesorioInicio: original.accesorioInicio,
        accMed: original.accMed,
      });
      expect(flechaAlInicio(eng, guardado)).toBe(!antes);
      boton.click();
      expect(flechaAlInicio(eng, ramal)).toBe(antes);
      expect(ctx.setContextMenuState).toHaveBeenCalledWith(null);
    } finally {
      await vista.unmount();
    }
  },
);
