// @vitest-environment jsdom
/** El montante RCI sí lleva selector de Ø en el dibujo (ped. usuario 2026-12-28, revierte el
 *  de 2026-12-10): «—» (valor '', sin opción «auto») = Ø calculado en Gabinetes; opciones ≥4″. */
import { describe, expect, it, vi } from 'vitest';
import { renderYVer } from '../../../../../../test/render.tsx';
import { DiameterSelect, GhostDiameterSection } from '../diameterSelector/DiameterSection.tsx';
import type { PlanoBajante } from '../../../../lib/PlanoEngine/PlanoState.ts';

function propsPara(element: PlanoBajante) {
  return {
    element,
    selectedNivel: null,
    isGhostClick: false,
    engineRef: { current: null },
    selElement: null,
    setSelElement: vi.fn(),
    setContextMenuState: vi.fn(),
    planosCtx: { plans: [] },
    updateGhostField: vi.fn(),
  };
}

describe('selector de Ø en dibujo — montante RCI', () => {
  it('montante rci: con selector (real y fantasma), sin opción «auto» y Ø legacy visible', async () => {
    const el = { id: 'MRCI1', tipo: 'montante', net: 'rci', dNominal: '2"' } as PlanoBajante;
    const contReal = await renderYVer(<DiameterSelect {...propsPara(el)} />);
    const sel = contReal.querySelector<HTMLSelectElement>('select');
    expect(sel).not.toBeNull();
    expect(sel!.value).toBe('2"'); // legacy <4″ guardado: se conserva visible
    expect(sel!.options[0].value).toBe('');
    expect(sel!.options[0].textContent).toBe('—');
    expect([...sel!.options].some((o) => o.textContent === 'auto')).toBe(false);
    const contGhost = await renderYVer(<GhostDiameterSection {...propsPara(el)} />);
    expect(contGhost.querySelector('select')).not.toBeNull();
  });

  it('montante rci sin Ø digitado: el select queda en «—» (valor vacío = calculado en Gabinetes)', async () => {
    const el = { id: 'MRCI1', tipo: 'montante', net: 'rci', dNominal: '' } as PlanoBajante;
    const cont = await renderYVer(<DiameterSelect {...propsPara(el)} />);
    expect(cont.querySelector<HTMLSelectElement>('select')!.value).toBe('');
  });

  it('bajante san: el selector sigue presente', async () => {
    const el = { id: 'BAN1', tipo: 'bajante', net: 'san', dNominal: '4"' } as PlanoBajante;
    const cont = await renderYVer(<DiameterSelect {...propsPara(el)} />);
    expect(cont.querySelector('select')).not.toBeNull();
  });
});
