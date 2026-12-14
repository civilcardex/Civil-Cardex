import { vi } from 'vitest';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';
import { ramalConDefaults } from './ramalFixtures.ts';

// Factories compartidas por RCIAutoDraw.test.ts (integración), rciAutoDrawSeeding.test.ts
// (círculos/siembra/paralelos) y rciAutoDrawWalls.test.ts (muros): sin estado mutable —
// cada llamada crea motor/ramal nuevos, igual que en el archivo único original.

/** Engine mínimo para las funciones de dibujo automático: escala 0.5 m/px estándar
 *  (cmToPlanePx: 1 m = 37.79 px aprox), ramales en el array vivo y no-op de render/dirty. */
export function motorDe(ramales: PlanoRamal[], guideLines: unknown[] = []): IPlanoEngineCore {
  return {
    ramales,
    guideLines,
    bajantes: [],
    scaleM: 0.5,
    nivelActual: { n: 1, label: 'P1' } as never,
    _ramalDefaults: { material: '', diametro: '' } as never,
    _netCounts: {},
    pxToM: (px: number) => (px / 96) * 2.54 * 0.5,
    updateElementById: vi.fn((id: string, fields: Record<string, unknown>) => {
      const r = ramales.find((x) => x.id === id);
      if (r) Object.assign(r, fields);
    }),
    render: vi.fn(),
    _markDirty: vi.fn(),
  } as unknown as IPlanoEngineCore;
}

/** Ramal rci (Red Contra Incendio) con los pts que pase cada caso y campos obligatorios en vacío; `totalL` queda en 0 a propósito. Ej: [[0,0],[755.9,0]] mide 10 m con motorDe. */
const baseR = ramalConDefaults({ net: 'rci', piso: '1' });
export function ramalDe(id: string, pts: number[][]): PlanoRamal {
  return baseR({ id, pts });
}
