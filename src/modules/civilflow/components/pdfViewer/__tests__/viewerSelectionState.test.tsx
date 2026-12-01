// @vitest-environment jsdom
/** Caracterización de los efectos de selección extraídos del visor: el ramal elegido actualiza
 *  sus controles y el listado, pero su pendiente no contamina el default de ramales nuevos. */
import { expect, it, vi } from 'vitest';
import { useRef, useState } from 'react';
import { renderEnJsdom } from '../../../../../test/render.tsx';
import { useViewerSelectionState } from '../useViewerSelectionState.ts';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { ElementItem } from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { ProbedElement } from '../tramoEditor/context.ts';

const boton = (raiz: ParentNode, nombre: string): HTMLButtonElement =>
  Array.from(raiz.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === nombre)!;

it('seleccionar un ramal al 3 % muestra 3 %; deseleccionar recupera el 2 % para ramales nuevos', async () => {
  const engine = {
    scheduleRender: vi.fn(),
    getElementsByNet: vi.fn(() => [{ id: 'R1' }]),
  } as unknown as PlanoEngine;

  function Probe() {
    const engineRef = useRef<PlanoEngine | null>(engine);
    const [activeNet] = useState('san');
    const [selElement, setSelElement] = useState<ProbedElement | null>(null);
    const [pendSel] = useState<Record<string, number>>({ san: 2 });
    const [diamSel, setDiamSel] = useState<Record<string, string>>({ san: '1/2' });
    const [pendInput, setPendInput] = useState('');
    const [drawnElements, setDrawnElements] = useState<ElementItem[]>([]);
    useViewerSelectionState({
      engineRef,
      activeNet,
      selElement,
      pendSel,
      setDiamSel,
      setPendInput,
      setDrawnElements,
    });
    return (
      <>
        <output aria-label="controles">
          {JSON.stringify({
            diam: diamSel.san,
            pendiente: pendInput,
            defaultNuevo: pendSel.san,
            elementos: drawnElements.length,
          })}
        </output>
        <button
          type="button"
          aria-label="seleccionar"
          onClick={() =>
            setSelElement({
              id: 'R1',
              net: 'san',
              diametro: '3"',
              pendiente: 3,
            } as ProbedElement)
          }
        />
        <button type="button" aria-label="deseleccionar" onClick={() => setSelElement(null)} />
      </>
    );
  }

  const r = await renderEnJsdom(<Probe />);
  try {
    const leer = (): { diam: string; pendiente: string; defaultNuevo: number; elementos: number } =>
      JSON.parse(r.container.querySelector('output')!.textContent!);
    // Al montar no hay cambio de selección: los efectos conservan los valores iniciales.
    expect(leer()).toEqual({ diam: '1/2', pendiente: '', defaultNuevo: 2, elementos: 0 });

    boton(r.container, 'seleccionar').click();
    await r.flush();
    expect(leer()).toEqual({ diam: '3"', pendiente: '3', defaultNuevo: 2, elementos: 1 });
    expect(engine.scheduleRender).toHaveBeenCalledTimes(1);
    expect(engine.getElementsByNet).toHaveBeenLastCalledWith('san');

    boton(r.container, 'deseleccionar').click();
    await r.flush();
    expect(leer()).toEqual({ diam: '', pendiente: '2', defaultNuevo: 2, elementos: 1 });
  } finally {
    await r.unmount();
  }
});
