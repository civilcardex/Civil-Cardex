// @vitest-environment jsdom
/** El desplegable de accesorio del cuerpo del ramal debe seguir disponible en una punta
 *  aunque su accesorio esté vacío: poner → quitar («Ninguno») → volver a poner (ped. usuario
 *  2026-12-17). Antes, al reabrir el menú en la punta el selector desaparecía. */
import { describe, expect, it, vi } from 'vitest';
import { renderYVer } from '../../../../../../test/render.tsx';
import { MidRamalAccessorySelector } from '../midRamalAccessorySelector.tsx';
import type { PlanoRamal } from '../../../../lib/PlanoEngine/PlanoState.ts';

const propsPara = (element: PlanoRamal, x: number, y: number) => ({
  element,
  midRamalHit: { segmentIdx: 0, x, y },
  engineRef: { current: null },
  selElement: null,
  setSelElement: vi.fn(),
  setContextMenuState: vi.fn(),
});

const SEL = 'select[aria-label="Accesorio en cuerpo del ramal"]';

describe('selector de accesorio en cuerpo del ramal', () => {
  it('en la PUNTA con accesorio vacío sigue apareciendo (se puede volver a poner)', async () => {
    const el = {
      id: 'RAF1',
      net: 'af',
      pts: [
        [0, 0],
        [100, 0],
      ],
    } as unknown as PlanoRamal;
    const cont = await renderYVer(<MidRamalAccessorySelector {...propsPara(el, 100, 0)} />);
    expect(cont.querySelector(SEL)).not.toBeNull();
  });

  it('a mitad de segmento aparece igual', async () => {
    const el = {
      id: 'RAF1',
      net: 'af',
      pts: [
        [0, 0],
        [100, 0],
      ],
    } as unknown as PlanoRamal;
    const cont = await renderYVer(<MidRamalAccessorySelector {...propsPara(el, 50, 0)} />);
    expect(cont.querySelector(SEL)).not.toBeNull();
  });

  it('rci: sin codos ni tee en el cuerpo; rociadores y válvulas siguen disponibles', async () => {
    // Un quiebre es un vértice del trazo y una tee nace al conectar otro ramal (ped. 2026-12-17).
    const el = {
      id: 'RRCI1',
      net: 'rci',
      pts: [
        [0, 0],
        [100, 0],
      ],
    } as unknown as PlanoRamal;
    const cont = await renderYVer(<MidRamalAccessorySelector {...propsPara(el, 50, 0)} />);
    const valores = [...(cont.querySelector(SEL) as HTMLSelectElement).options].map((o) => o.value);
    expect(valores).not.toContain('codo45rc');
    expect(valores).not.toContain('codo90rc');
    expect(valores).not.toContain('codo90rl');
    expect(valores).not.toContain('teeDirecto');
    expect(valores).toContain('valvMariposa');
    expect(valores.some((v) => v.startsWith('rociador'))).toBe(true);
  });

  it('rci: un codo YA colocado en el vértice sigue en la lista para editarlo o quitarlo', async () => {
    const el = {
      id: 'RRCI1',
      net: 'rci',
      pts: [
        [0, 0],
        [50, 0],
        [100, 0],
      ],
      accMed: { accMed1: 'codo90rc' },
    } as unknown as PlanoRamal;
    const cont = await renderYVer(<MidRamalAccessorySelector {...propsPara(el, 50, 0)} />);
    const sel = cont.querySelector<HTMLSelectElement>(SEL)!;
    expect([...sel.options].map((o) => o.value)).toContain('codo90rc');
    expect(sel.value).toBe('codo90rc');
  });

  it('en el VÉRTICE donde se borró el accesorio («Ninguno») reaparece para volver a ponerlo', async () => {
    // Estado tras quitar: el vértice sigue en pts pero su clave accMed ya no existe.
    const el = {
      id: 'RAF1',
      net: 'af',
      pts: [
        [0, 0],
        [50, 0],
        [100, 0],
      ],
      accMed: {},
    } as unknown as PlanoRamal;
    const cont = await renderYVer(<MidRamalAccessorySelector {...propsPara(el, 50, 0)} />);
    const sel = cont.querySelector<HTMLSelectElement>(SEL);
    expect(sel).not.toBeNull();
    expect(sel!.value).toBe(''); // «Ninguno»: el desplegable queda listo para elegir otro
  });
});
