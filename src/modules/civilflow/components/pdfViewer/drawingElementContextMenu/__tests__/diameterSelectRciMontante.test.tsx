// @vitest-environment jsdom
/** El montante RCI no lleva selector de Ø en el dibujo (ped. usuario 2026-12-10): su
 *  diámetro vive en Entradas → Montantes (mínimo 4″). El resto de bajantes sí lo conserva. */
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
  it('montante rci: sin selector (real ni fantasma)', async () => {
    const el = { id: 'MRCI1', tipo: 'montante', net: 'rci', dNominal: '2"' } as PlanoBajante;
    const contReal = await renderYVer(<DiameterSelect {...propsPara(el)} />);
    expect(contReal.querySelector('select')).toBeNull();
    const contGhost = await renderYVer(<GhostDiameterSection {...propsPara(el)} />);
    expect(contGhost.querySelector('select')).toBeNull();
  });

  it('bajante san: el selector sigue presente', async () => {
    const el = { id: 'BAN1', tipo: 'bajante', net: 'san', dNominal: '4"' } as PlanoBajante;
    const cont = await renderYVer(<DiameterSelect {...propsPara(el)} />);
    expect(cont.querySelector('select')).not.toBeNull();
  });
});
