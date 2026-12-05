// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { MutableRefObject } from 'react';
import { useViewerDirtySweep } from '../useViewerDirtySweep.ts';
import { useMaterialRciInjection } from '../useMaterialRciInjection.ts';
import { renderYVer } from '../../../../../test/render.tsx';
import { saveToStorage } from '../../../services/storageService.ts';
import { TRAZOS_PREFIX } from '../../../constants/storage-keys.ts';
import { EV_TRAZOS_SAVED } from '../../../utils/fixtureEvents.ts';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoRamal } from '../../../lib/PlanoEngine/PlanoState.ts';

/**
 * Hooks del visor con índices por objeto/por celda: el barrido de diámetros debe curar los
 * mismos bajantes que el recorrido completo y la inyección RCI debe pintar una sola vez por
 * cambio. Ej: montante de 2" con ramal de 4" conectado → sube a 4".
 */

function ramal(extra: Record<string, unknown>): PlanoRamal {
  return {
    id: 'RS1',
    net: 'san',
    tipo: 'ramal',
    pts: [
      [0, 0],
      [10, 0],
    ],
    diametro: '',
    label: 'RS1',
    ...extra,
  } as unknown as PlanoRamal;
}

function bajante(extra: object) {
  return {
    id: 'BAN1',
    net: 'san',
    tipo: 'bajante',
    code: 'BAN1',
    x: 0,
    y: 0,
    dNominal: '2"',
    recibeDeIds: [],
    alimentaIds: [],
    ...extra,
  };
}

function montarBarrido() {
  const holder: { barre: ((eng: PlanoEngine) => void) | null } = { barre: null };
  function Probe() {
    const { barreAparatos } = useViewerDirtySweep();
    holder.barre = barreAparatos;
    return null;
  }
  return { holder, Probe };
}

describe('useViewerDirtySweep (auto-bump de diámetros)', () => {
  it('sube el diámetro del bajante por asociación de id', async () => {
    const { holder, Probe } = montarBarrido();
    await renderYVer(<Probe />);
    const b = bajante({ recibeDeIds: ['RS1'] });
    const eng = {
      ramales: [ramal({ diametro: '4"' })],
      bajantes: [b],
      triggerAlert: () => {},
    } as unknown as PlanoEngine;
    holder.barre!(eng);
    expect(b.dNominal).toBe('4"');
  });

  it('sube por cercanía de extremo (<2.0) sin asociación de id', async () => {
    const { holder, Probe } = montarBarrido();
    await renderYVer(<Probe />);
    const b = bajante({ tipo: 'montante', x: 11, y: 0 });
    const eng = {
      ramales: [ramal({ diametro: '3"' })],
      bajantes: [b],
      triggerAlert: () => {},
    } as unknown as PlanoEngine;
    holder.barre!(eng);
    expect(b.dNominal).toBe('3"');
  });

  it('no toca un ramal lejano ni de otra red', async () => {
    const { holder, Probe } = montarBarrido();
    await renderYVer(<Probe />);
    const lejos = bajante({ x: 500, y: 500 });
    const otraRed = bajante({ id: 'BAN2', x: 11, y: 0, recibeDeIds: ['RA1'] });
    const eng = {
      ramales: [
        ramal({
          id: 'RS1',
          diametro: '4"',
          pts: [
            [100, 100],
            [110, 100],
          ],
        }),
        ramal({ id: 'RA1', net: 'af', diametro: '4"' }),
      ],
      bajantes: [lejos, otraRed],
      triggerAlert: () => {},
    } as unknown as PlanoEngine;
    holder.barre!(eng);
    expect(lejos.dNominal).toBe('2"');
    expect(otraRed.dNominal).toBe('2"');
  });

  it('gana el mayor diámetro conectado', async () => {
    const { holder, Probe } = montarBarrido();
    await renderYVer(<Probe />);
    const b = bajante({ recibeDeIds: ['RS1', 'RS2'] });
    const eng = {
      ramales: [ramal({ id: 'RS1', diametro: '3"' }), ramal({ id: 'RS2', diametro: '6"' })],
      bajantes: [b],
      triggerAlert: () => {},
    } as unknown as PlanoEngine;
    holder.barre!(eng);
    expect(b.dNominal).toBe('6"');
  });

  it('un id duplicado con la copia de mayor diámetro también cura el bajante', async () => {
    const { holder, Probe } = montarBarrido();
    await renderYVer(<Probe />);
    const b = bajante({ recibeDeIds: ['RS1'] });
    const eng = {
      ramales: [
        ramal({ id: 'RS1', diametro: '2"' }),
        // Copia legacy del mismo id, lejos de la bajante: solo entra por el índice de ids.
        ramal({
          id: 'RS1',
          diametro: '4"',
          pts: [
            [500, 500],
            [510, 500],
          ],
        }),
      ],
      bajantes: [b],
      triggerAlert: () => {},
    } as unknown as PlanoEngine;
    holder.barre!(eng);
    expect(b.dNominal).toBe('4"');
  });
});

describe('useMaterialRciInjection', () => {
  it('inyecta material/Ø del doc RCI y solo repinta cuando algo cambió', async () => {
    let renders = 0;
    const rci = ramal({ id: 'RCI1', net: 'rci', material: '', diametro: '' });
    const eng = {
      ramales: [rci],
      render: () => {
        renders++;
      },
    } as unknown as PlanoEngine;
    const engineRef = { current: eng } as unknown as MutableRefObject<PlanoEngine | null>;
    saveToStorage(TRAZOS_PREFIX + '9', {
      ramales: [{ id: 'RCI1', net: 'rci', tipo: 'ramal', material: 'Acero', diametro: '2"' }],
    });
    function Probe() {
      useMaterialRciInjection(engineRef, 9);
      return null;
    }
    await renderYVer(<Probe />);
    expect(rci.material).toBe('Acero');
    expect(rci.diametro).toBe('2"');
    expect(renders).toBe(1);
    // Mismo doc otra vez: idempotente, sin repintar.
    window.dispatchEvent(new Event(EV_TRAZOS_SAVED));
    expect(renders).toBe(1);
    // Cambio real en el doc: repinta una vez más.
    saveToStorage(TRAZOS_PREFIX + '9', {
      ramales: [{ id: 'RCI1', net: 'rci', tipo: 'ramal', material: 'PVC', diametro: '2"' }],
    });
    window.dispatchEvent(new Event(EV_TRAZOS_SAVED));
    expect(rci.material).toBe('PVC');
    expect(renders).toBe(2);
  });
});
