import { describe, it, expect } from 'vitest';
import { peoresParejasBajoMinimo } from './closeValidation';

describe('peoresParejasBajoMinimo · grilla espacial con paridad exacta', () => {
  /** Referencia: el doble bucle original. */
  const ingenuo = (
    centros: Array<{ pt: number[]; ramal: string; lbl: string }>,
    minPx: number,
    tolPx = 0,
  ) => {
    const peor = new Map<string, { d: number; a: string; b: string }>();
    const nom = (x: (typeof centros)[number]) => (x.ramal ? `${x.ramal} ${x.lbl}` : x.lbl);
    for (let i = 0; i < centros.length; i++) {
      for (let j = i + 1; j < centros.length; j++) {
        const a = centros[i];
        const b = centros[j];
        const d = Math.hypot(a.pt[0] - b.pt[0], a.pt[1] - b.pt[1]);
        if (d < 0.5 || d >= minPx - tolPx) continue;
        const clave = [a.ramal, b.ramal].sort().join('|') || `${i}|${j}`;
        const prev = peor.get(clave);
        if (!prev || d < prev.d) peor.set(clave, { d, a: nom(a), b: nom(b) });
      }
    }
    return [...peor.values()];
  };

  it('mismo resultado que el doble bucle en un set determinista', () => {
    let s = 7;
    const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    const centros = Array.from({ length: 120 }, (_, i) => ({
      pt: [rnd() * 500, rnd() * 500],
      ramal: 'R' + (i % 9),
      lbl: 'ROC-' + i,
    }));
    expect(peoresParejasBajoMinimo(centros, 90, 0.01)).toEqual(ingenuo(centros, 90, 0.01));
  });

  it('todos los centros en la misma celda: no se pierde ninguna pareja', () => {
    const centros = Array.from({ length: 30 }, (_, i) => ({
      pt: [i * 0.1, 0],
      ramal: 'R' + i,
      lbl: 'ROC-' + i,
    }));
    expect(peoresParejasBajoMinimo(centros, 5)).toEqual(ingenuo(centros, 5));
  });
});
