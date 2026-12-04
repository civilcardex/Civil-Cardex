import { describe, it, expect } from 'vitest';
import { flipRamalFlow } from '../drawingFlow.ts';
import { reverseRamalEndpoints } from '../drawingUtils.ts';
import type { PlanoRamal } from '../PlanoState.ts';

// Regresión H-07 (auditoría 2026-12-04): invertir el sentido intercambia ini/fin del texto,
// pero las posiciones arrastradas de las etiquetas Inicio/Fin (extremosEtiquetas) no se
// permutaban: el texto saltaba de extremo y se seguía pintando en el sitio viejo.

function makeRamal(): PlanoRamal {
  return {
    id: 'RRCI1',
    net: 'rci',
    tipo: 'ramal',
    padre: null,
    pts: [
      [0, 0],
      [100, 0],
    ],
    totalL: 100,
    label: 'RRCI1',
    ini: 'A',
    fin: 'B',
    piso: 'P1',
    dz: '',
    uc: 0,
    labelX: 0,
    labelY: 0,
    labelAngle: 0,
    material: '',
    diametro: '',
    pendiente: 0,
    extremosEtiquetas: { fin: [10, 20] },
  } as unknown as PlanoRamal;
}

describe('invertir sentido — etiquetas de extremo', () => {
  it('flipRamalFlow intercambia las posiciones Inicio/Fin', () => {
    const r = makeRamal();
    flipRamalFlow(r);
    expect(r.extremosEtiquetas).toEqual({ ini: [10, 20] });
  });

  it('reverseRamalEndpoints intercambia las posiciones Inicio/Fin', () => {
    const r = makeRamal();
    reverseRamalEndpoints(r);
    expect(r.extremosEtiquetas).toEqual({ ini: [10, 20] });
  });

  it('sin posiciones guardadas no crea claves vacías', () => {
    const r = makeRamal();
    r.extremosEtiquetas = undefined;
    flipRamalFlow(r);
    expect(r.extremosEtiquetas).toBeUndefined();
  });
});
